// Dados de uso fictícios para o Relatório de Uso — SOMENTE ambiente local.
//
//   pnpm usage:mock           gera 90 dias de eventos (recria os anteriores deste script)
//   pnpm usage:mock --clean   remove os eventos, usuários, dashboards e formulários criados aqui
//
// Precisa da base do `pnpm documents:mock` (workspaces, usuários e documentos [MOCK]). Grava direto no banco:
// AuditLog (marcado com metadata.mock = 'usage-report') e UserActivityDay.
import bcrypt from 'bcryptjs'
import prismaPkg from '@prisma/client'

import { MOCK_PASSWORD, MOCK_USERS, MOCK_WORKSPACES, assertLocalEnvironment } from './lib.mjs'

const { PrismaClient } = prismaPkg
const isClean = process.argv.includes('--clean')

assertLocalEnvironment({ needDatabase: true, needApp: false })

const prisma = new PrismaClient()

const MOCK_TAG = 'usage-report'
const DAYS = 90
const USAGE_PREFIX = '[MOCK] Uso'

// Usuários extras, com assiduidade diferente (chance de usar num dia útil)
const EXTRA_USERS = [
  { key: 'ana', name: `${USAGE_PREFIX} Ana`, workspace: 'alfa', assiduity: 0.92 },
  { key: 'bruno', name: `${USAGE_PREFIX} Bruno`, workspace: 'alfa', assiduity: 0.7 },
  { key: 'carla', name: `${USAGE_PREFIX} Carla`, workspace: 'alfa', assiduity: 0.35 },
  { key: 'diego', name: `${USAGE_PREFIX} Diego`, workspace: 'beta', assiduity: 0.8 },
  { key: 'elisa', name: `${USAGE_PREFIX} Elisa`, workspace: 'beta', assiduity: 0.2 },
  { key: 'fabio', name: `${USAGE_PREFIX} Fábio`, workspace: 'beta', assiduity: 0.08 },
  { key: 'gabi', name: `${USAGE_PREFIX} Gabi`, workspace: 'privado', assiduity: 0.5 },
  { key: 'hugo', name: `${USAGE_PREFIX} Hugo`, workspace: 'alfa', assiduity: 0 }
].map(u => ({ ...u, email: `mock.uso.${u.key}@example.test` }))

const BASE_ASSIDUITY = {
  superAdmin: 0.6,
  subAdmin: 0.5,
  adminAlfa: 0.55,
  adminBeta: 0.4,
  userAlfa: 0.65,
  userBeta: 0.3
}

const DASHBOARDS = {
  alfa: ['Vendas Mensais', 'Funil Comercial', 'Estoque', 'Financeiro'],
  beta: ['Operações', 'Atendimento', 'SLA'],
  privado: ['Diretoria']
}

const FORMS = {
  alfa: ['Solicitação de Compra', 'Reembolso', 'Chamado de TI'],
  beta: ['Ocorrência', 'Pesquisa de Satisfação'],
  privado: ['Aprovação de Orçamento']
}

// PRNG determinístico (mulberry32): o mesmo mock a cada execução
let seed = 20261215

const random = () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)

  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const chance = p => random() < p
const int = (min, max) => min + Math.floor(random() * (max - min + 1))

// Escolha com preferência pelos primeiros itens (alguns itens bem mais populares que outros)
const pickPopular = items => items[Math.min(items.length - 1, Math.floor(items.length * random() ** 2.2))]

// Hora local (São Paulo) concentrada no horário comercial
const pickHour = () => (chance(0.85) ? pickPopular([9, 10, 14, 11, 15, 16, 8, 13, 17, 12, 18]) : int(0, 23))

const todaySp = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)

const addDays = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)

const atLocal = (ymd, hour) =>
  new Date(`${ymd}T${String(hour).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}:00-03:00`)

async function clean() {
  const { count } = await prisma.auditLog.deleteMany({ where: { metadata: { path: ['mock'], equals: MOCK_TAG } } })
  const emails = [...Object.values(MOCK_USERS).map(u => u.email), ...EXTRA_USERS.map(u => u.email)]
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } })

  const days = await prisma.userActivityDay.deleteMany({ where: { userId: { in: users.map(u => u.id) } } })
  const extra = await prisma.user.deleteMany({ where: { email: { in: EXTRA_USERS.map(u => u.email) } } })
  const dashboards = await prisma.dashboard.deleteMany({ where: { title: { startsWith: USAGE_PREFIX } } })
  const forms = await prisma.form.deleteMany({ where: { title: { startsWith: USAGE_PREFIX } } })

  return { events: count, days: days.count, users: extra.count, dashboards: dashboards.count, forms: forms.count }
}

async function main() {
  const removed = await clean()

  if (isClean) {
    console.log('Removido:', removed)

    return
  }

  const workspaces = {}

  for (const [key, ws] of Object.entries(MOCK_WORKSPACES)) {
    workspaces[key] = await prisma.workspace.findUnique({ where: { slug: ws.slug } })
    if (!workspaces[key]) throw new Error(`Workspace ${ws.name} não existe: rode \`pnpm documents:mock\` antes`)
  }

  const password = await bcrypt.hash(MOCK_PASSWORD, 10)
  const people = []

  for (const [key, user] of Object.entries(MOCK_USERS)) {
    const row = await prisma.user.findUnique({ where: { email: user.email } })

    if (row && BASE_ASSIDUITY[key] !== undefined) people.push({ ...row, assiduity: BASE_ASSIDUITY[key] })
  }

  for (const user of EXTRA_USERS) {
    const row = await prisma.user.create({
      data: {
        name: user.name,
        email: user.email,
        password,
        role: 'user',
        status: 'active',
        termsAccepted: true,
        workspaceId: workspaces[user.workspace].id
      }
    })

    people.push({ ...row, assiduity: user.assiduity })
  }

  const content = {}

  for (const [key, ws] of Object.entries(workspaces)) {
    const dashboards = []
    const forms = []

    for (const title of DASHBOARDS[key]) {
      dashboards.push(
        await prisma.dashboard.create({
          data: {
            title: `${USAGE_PREFIX} ${title}`,
            workspaceId: ws.id,
            embedUrl: 'https://app.powerbi.com/view?r=mock',
            iframeCode: '<iframe src="https://app.powerbi.com/view?r=mock"></iframe>'
          }
        })
      )
    }

    for (const title of FORMS[key]) {
      forms.push(
        await prisma.form.create({
          data: {
            title: `${USAGE_PREFIX} ${title}`,
            workspaceId: ws.id,
            fields: [{ id: 'nome', type: 'text', label: 'Nome', required: true }],
            webhookUrl: 'http://localhost/mock-webhook',
            allowPublicLink: true
          }
        })
      )
    }

    const files = await prisma.documentFile.findMany({
      where: { workspaceId: ws.id },
      select: { id: true, name: true, folderId: true },
      orderBy: { createdAt: 'asc' }
    })

    content[ws.id] = { dashboards, forms, files }
  }

  const events = []
  const activityDays = []
  const today = todaySp()

  const push = (userId, tenantId, action, entityType, entityId, at, extra = {}) =>
    events.push({
      userId,
      tenantId,
      action,
      entityType,
      entityId,
      createdAt: at,
      after: extra.after ?? null,
      metadata: { mock: MOCK_TAG, ...(extra.name ? { name: extra.name } : {}) }
    })

  for (let i = DAYS - 1; i >= 0; i--) {
    const day = addDays(today, -i)
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    // Uso cresce um pouco ao longo do período
    const trend = 0.75 + 0.35 * ((DAYS - i) / DAYS)

    for (const person of people) {
      if (!chance(person.assiduity * trend * (weekend ? 0.15 : 1))) continue

      // Admin e superAdmin também veem o conteúdo de outros workspaces
      const home = person.workspaceId ?? workspaces.alfa.id
      const tenant = person.role === 'superAdmin' && chance(0.5) ? workspaces.beta.id : home
      const { dashboards, forms, files } = content[tenant]

      activityDays.push({ userId: person.id, day: new Date(`${day}T00:00:00Z`), workspaceId: person.workspaceId })

      if (chance(0.15)) push(person.id, home, 'USER_LOGIN', 'session', null, atLocal(day, pickHour()))

      for (let n = int(1, 4); n > 0; n--) {
        const d = pickPopular(dashboards)

        push(person.id, tenant, 'DASHBOARD_VIEW', 'dashboard', d.id, atLocal(day, pickHour()))
      }

      if (forms.length && chance(0.45)) {
        const f = pickPopular(forms)

        push(person.id, tenant, 'FORM_VIEW', 'form', f.id, atLocal(day, pickHour()), { name: f.title })

        if (chance(0.65)) {
          const action = chance(0.06) ? 'FORM_SUBMIT_FAILED' : chance(0.05) ? 'FORM_SUBMIT_REJECTED' : 'FORM_SUBMIT'

          push(person.id, tenant, action, 'form', f.id, atLocal(day, pickHour()), {
            name: f.title,
            after: action === 'FORM_SUBMIT' ? { isPublicSubmission: false } : { reason: 'webhook_timeout' }
          })
        }
      }

      if (files.length && chance(0.6)) {
        for (let n = int(1, 3); n > 0; n--) {
          const file = pickPopular(files)

          push(person.id, tenant, 'DOCUMENT_FILE_VIEW', 'document_file', file.id, atLocal(day, pickHour()), {
            name: file.name
          })

          if (chance(0.25)) {
            push(person.id, tenant, 'DOCUMENT_FILE_DOWNLOAD', 'document_file', file.id, atLocal(day, pickHour()), {
              name: file.name
            })
          }
        }
      }

      if (files.length && chance(person.role === 'user' ? 0.03 : 0.12)) {
        const file = files[int(0, files.length - 1)]

        push(person.id, tenant, 'DOCUMENT_FILE_UPLOAD', 'document_file', file.id, atLocal(day, pickHour()), {
          name: file.name,
          after: { name: file.name }
        })
      }
    }

    // Envios por link público (sem usuário)
    if (!weekend && chance(0.5)) {
      const f = content[workspaces.alfa.id].forms[0]

      push(null, workspaces.alfa.id, 'FORM_SUBMIT', 'form', f.id, atLocal(day, pickHour()), {
        name: f.title,
        after: { isPublicSubmission: true }
      })
    }
  }

  // Data de hoje não pode passar do agora
  const now = Date.now()
  const valid = events.filter(e => e.createdAt.getTime() <= now)

  for (let i = 0; i < valid.length; i += 1000) {
    await prisma.auditLog.createMany({ data: valid.slice(i, i + 1000) })
  }

  await prisma.userActivityDay.createMany({ data: activityDays, skipDuplicates: true })

  // lastActivityAt coerente com o último dia gerado
  for (const person of people) {
    const last = activityDays.filter(d => d.userId === person.id).at(-1)

    if (last) {
      await prisma.user.update({
        where: { id: person.id },
        data: { lastActivityAt: new Date(Math.min(now, last.day.getTime() + 15 * 60 * 60 * 1000)) }
      })
    }
  }

  console.log(`\n${valid.length} eventos e ${activityDays.length} dias de atividade em ${DAYS} dias.`)
  console.log(
    `${EXTRA_USERS.length} usuários extras (senha ${MOCK_PASSWORD}), dashboards e formulários "${USAGE_PREFIX} ...".`
  )
  console.log('Abra /br/apps/usage-report com mock.superadmin@example.test.')
}

main()
  .catch(error => {
    console.error(`\n✖ ${error.message}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
