import { Prisma } from '@prisma/client'

import { prisma } from '@/libs/prisma'

/**
 * Relatório de Uso (superAdmin e subAdmin): agrega o AuditLog e o UserActivityDay de um período.
 *
 * - Dias e horários no fuso de São Paulo (UTC-3, sem horário de verão desde 2019). AuditLog.createdAt é UTC.
 * - Visualizações de dashboard, formulário e arquivo são deduplicadas na gravação (uma por usuário e item a cada
 *   15 min), então contam "sessões de visualização", não cliques. Downloads contam todos.
 * - Conteúdo (dashboards, formulários, documentos) é agrupado pelo workspace do item (AuditLog.tenantId);
 *   usuários, pelo workspace de origem deles. Um convidado que vê dashboard de outro workspace conta na atividade
 *   do workspace do dashboard e entre os usuários do seu próprio workspace.
 * - Envio por link público não tem usuário: entra nas contagens, mas não nos rankings de usuários.
 */

const TZ = 'America/Sao_Paulo'
const TZ_OFFSET = '-03:00'
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_RANGE_DAYS = 366
const MAX_WORKSPACES = 100
const TOP_LIMIT = 10
const USER_LIMIT = 30
const HIGH_ADMIN_ROLES = ['superAdmin', 'subAdmin']

export const USAGE_ACTIONS = {
  login: ['USER_LOGIN'],
  dashboardView: ['DASHBOARD_VIEW'],
  formView: ['FORM_VIEW'],
  formSubmit: ['FORM_SUBMIT'],
  formError: ['FORM_SUBMIT_FAILED', 'FORM_SUBMIT_REJECTED'],
  fileView: ['DOCUMENT_FILE_VIEW'],
  fileDownload: ['DOCUMENT_FILE_DOWNLOAD'],
  fileCreate: ['DOCUMENT_FILE_UPLOAD', 'DOCUMENT_HTML_CREATE', 'DOCUMENT_SITE_CREATE']
}

const ALL_ACTIONS = Object.values(USAGE_ACTIONS).flat()

// Ações que mostram uso de fato (mapa de horários e "ações" por usuário). Erro de envio também é tentativa de uso.
const USE_ACTIONS = ALL_ACTIONS.filter(a => a !== 'USER_LOGIN')

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Data de hoje (YYYY-MM-DD) em São Paulo */
const todayInTz = () => new Date(Date.now() + Number(TZ_OFFSET.slice(0, 3)) * 60 * 60 * 1000).toISOString().slice(0, 10)

const addDays = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

const daysBetween = (from, to) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1

/** Lê e valida os filtros. Padrão: últimos 30 dias até hoje. */
export function parseUsageReportParams(searchParams) {
  const today = todayInTz()
  let to = searchParams.get('to') || today
  let from = searchParams.get('from') || addDays(to, -29)

  if (!DATE_RE.test(from) || !DATE_RE.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
    return { ok: false, message: 'Datas inválidas (use AAAA-MM-DD)' }
  }

  if (from > to) [from, to] = [to, from]

  if (daysBetween(from, to) > MAX_RANGE_DAYS) {
    return { ok: false, message: `O período pode ter no máximo ${MAX_RANGE_DAYS} dias` }
  }

  return {
    ok: true,
    params: {
      from,
      to,
      // ?workspaceIds=a,b (vazio = todos). Aceita também ?tenantId= de links antigos
      workspaceIds: [
        ...new Set(
          (searchParams.get('workspaceIds') || searchParams.get('tenantId') || '')
            .split(',')
            .map(id => id.trim())
            .filter(Boolean)
        )
      ].slice(0, MAX_WORKSPACES),
      includeAdmins: searchParams.get('includeAdmins') === '1'
    }
  }
}

const periodOf = (from, to) => {
  const days = daysBetween(from, to)

  return {
    from,
    to,
    days,
    start: new Date(`${from}T00:00:00.000${TZ_OFFSET}`),
    end: new Date(`${to}T23:59:59.999${TZ_OFFSET}`)
  }
}

// ── Fragmentos SQL (sempre parametrizados) ─────

// createdAt é timestamp sem fuso gravado em UTC: compara com o instante convertido para UTC
const inPeriodSql = period =>
  Prisma.sql`a."createdAt" >= (${period.start.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    AND a."createdAt" <= (${period.end.toISOString()}::timestamptz AT TIME ZONE 'UTC')`

const localTimeSql = Prisma.sql`((a."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ})`

const actionsSql = actions => Prisma.sql`a."action" = ANY(${actions}::text[])`

// Workspaces privados (só superAdmin e convidados os veem) ficam fora do relatório inteiro
const notPrivateSql = (column, privateIds) =>
  privateIds.length
    ? Prisma.sql`AND (${Prisma.raw(column)} IS NULL OR ${Prisma.raw(column)} <> ALL(${privateIds}::text[]))`
    : Prisma.empty

// Filtro de workspaces: só os escolhidos (lista vazia = todos)
const inWorkspacesSql = (column, workspaceIds) =>
  workspaceIds.length ? Prisma.sql`AND ${Prisma.raw(column)} = ANY(${workspaceIds}::text[])` : Prisma.empty

const scopeSql = ({ workspaceIds, adminIds, privateIds }) =>
  Prisma.sql`${inWorkspacesSql('a."tenantId"', workspaceIds)}
    ${notPrivateSql('a."tenantId"', privateIds)}
    ${adminIds.length ? Prisma.sql`AND (a."userId" IS NULL OR a."userId" <> ALL(${adminIds}::text[]))` : Prisma.empty}`

const activityScopeSql = ({ workspaceIds, adminIds, privateIds }) =>
  Prisma.sql`${inWorkspacesSql('d."workspaceId"', workspaceIds)}
    ${notPrivateSql('d."workspaceId"', privateIds)}
    ${adminIds.length ? Prisma.sql`AND d."userId" <> ALL(${adminIds}::text[])` : Prisma.empty}`

// COUNT(*) FILTER por grupo de ações: uma coluna por chave de USAGE_ACTIONS
const filterCountsSql = Prisma.join(
  Object.entries(USAGE_ACTIONS).map(
    ([key, actions]) =>
      Prisma.sql`COUNT(*) FILTER (WHERE a."action" = ANY(${actions}::text[]))::int AS ${Prisma.raw(`"${key}"`)}`
  ),
  ', '
)

const loggedNameSql = Prisma.sql`MAX(COALESCE(a."metadata"->>'name', a."after"->>'name', a."after"->>'title'))`

const toNumber = value => (typeof value === 'bigint' ? Number(value) : Number(value ?? 0))

const emptyCounts = () => Object.fromEntries(Object.keys(USAGE_ACTIONS).map(key => [key, 0]))

const countsFromRow = row => Object.fromEntries(Object.keys(USAGE_ACTIONS).map(key => [key, toNumber(row?.[key])]))

// Total de ações de uso (sem logins)
const useTotal = counts =>
  Object.keys(USAGE_ACTIONS).reduce((sum, key) => (key === 'login' ? sum : sum + (counts[key] ?? 0)), 0)

// ── Consultas ─────

async function countsByGroup(period, scope) {
  const [row] = await prisma.$queryRaw`
    SELECT ${filterCountsSql}
    FROM "AuditLog" a
    WHERE ${inPeriodSql(period)} AND ${actionsSql(ALL_ACTIONS)} ${scopeSql(scope)}`

  return countsFromRow(row)
}

async function activeUserCount(period, scope) {
  const [row] = await prisma.$queryRaw`
    SELECT COUNT(DISTINCT d."userId")::int AS "count"
    FROM "UserActivityDay" d
    WHERE d."day" BETWEEN ${period.from}::date AND ${period.to}::date ${activityScopeSql(scope)}`

  return toNumber(row?.count)
}

async function dailySeries(period, scope) {
  const [events, active] = await Promise.all([
    prisma.$queryRaw`
      SELECT to_char(${localTimeSql}::date, 'YYYY-MM-DD') AS "day", ${filterCountsSql}
      FROM "AuditLog" a
      WHERE ${inPeriodSql(period)} AND ${actionsSql(ALL_ACTIONS)} ${scopeSql(scope)}
      GROUP BY 1`,
    prisma.$queryRaw`
      SELECT to_char(d."day", 'YYYY-MM-DD') AS "day", COUNT(*)::int AS "activeUsers"
      FROM "UserActivityDay" d
      WHERE d."day" BETWEEN ${period.from}::date AND ${period.to}::date ${activityScopeSql(scope)}
      GROUP BY 1`
  ])

  const eventsByDay = new Map(events.map(row => [row.day, countsFromRow(row)]))
  const activeByDay = new Map(active.map(row => [row.day, toNumber(row.activeUsers)]))

  return Array.from({ length: period.days }, (_, i) => {
    const day = addDays(period.from, i)
    const counts = eventsByDay.get(day) ?? emptyCounts()

    return {
      day,
      activeUsers: activeByDay.get(day) ?? 0,
      dashboards: counts.dashboardView,
      forms: counts.formView + counts.formSubmit,
      documents: counts.fileView + counts.fileDownload + counts.fileCreate,
      ...counts
    }
  })
}

async function hourlyHeatmap(period, scope) {
  const rows = await prisma.$queryRaw`
    SELECT EXTRACT(ISODOW FROM ${localTimeSql})::int AS "weekday", EXTRACT(HOUR FROM ${localTimeSql})::int AS "hour",
      COUNT(*)::int AS "count"
    FROM "AuditLog" a
    WHERE ${inPeriodSql(period)} AND ${actionsSql(USE_ACTIONS)} ${scopeSql(scope)}
    GROUP BY 1, 2`

  return rows.map(row => ({ weekday: toNumber(row.weekday), hour: toNumber(row.hour), count: toNumber(row.count) }))
}

/** Ranking de itens (entityId) por um grupo de ações */
async function topEntities(period, scope, { entityType, actions }) {
  const rows = await prisma.$queryRaw`
    SELECT a."entityId" AS "id", COUNT(*)::int AS "total", COUNT(DISTINCT a."userId")::int AS "users",
      MAX(a."tenantId") AS "tenantId", MAX(a."createdAt") AS "lastAt", ${loggedNameSql} AS "loggedName"
    FROM "AuditLog" a
    WHERE ${inPeriodSql(period)} AND ${actionsSql(actions)} AND a."entityType" = ${entityType}
      AND a."entityId" IS NOT NULL ${scopeSql(scope)}
    GROUP BY a."entityId"
    ORDER BY "total" DESC, "lastAt" DESC
    LIMIT ${TOP_LIMIT}`

  return rows.map(row => ({ ...row, total: toNumber(row.total), users: toNumber(row.users) }))
}

async function topForms(period, scope) {
  const actions = [...USAGE_ACTIONS.formView, ...USAGE_ACTIONS.formSubmit, ...USAGE_ACTIONS.formError]

  const rows = await prisma.$queryRaw`
    SELECT a."entityId" AS "id",
      COUNT(*) FILTER (WHERE a."action" = ANY(${USAGE_ACTIONS.formView}::text[]))::int AS "views",
      COUNT(*) FILTER (WHERE a."action" = ANY(${USAGE_ACTIONS.formSubmit}::text[]))::int AS "submits",
      COUNT(*) FILTER (WHERE a."action" = ANY(${USAGE_ACTIONS.formError}::text[]))::int AS "errors",
      COUNT(*) FILTER (WHERE a."action" = ANY(${USAGE_ACTIONS.formSubmit}::text[]) AND a."userId" IS NULL)::int
        AS "publicSubmits",
      COUNT(DISTINCT a."userId")::int AS "users",
      MAX(a."tenantId") AS "tenantId", MAX(a."createdAt") AS "lastAt", ${loggedNameSql} AS "loggedName"
    FROM "AuditLog" a
    WHERE ${inPeriodSql(period)} AND ${actionsSql(actions)} AND a."entityType" = 'form'
      AND a."entityId" IS NOT NULL ${scopeSql(scope)}
    GROUP BY a."entityId"
    ORDER BY "submits" DESC, "views" DESC
    LIMIT ${TOP_LIMIT}`

  return rows.map(row => ({
    ...row,
    views: toNumber(row.views),
    submits: toNumber(row.submits),
    errors: toNumber(row.errors),
    publicSubmits: toNumber(row.publicSubmits),
    users: toNumber(row.users)
  }))
}

async function countsByWorkspace(period, scope) {
  const rows = await prisma.$queryRaw`
    SELECT a."tenantId" AS "id", ${filterCountsSql}, COUNT(DISTINCT a."userId")::int AS "interactingUsers",
      MAX(a."createdAt") FILTER (WHERE a."action" = ANY(${USE_ACTIONS}::text[])) AS "lastAt"
    FROM "AuditLog" a
    WHERE ${inPeriodSql(period)} AND ${actionsSql(ALL_ACTIONS)} AND a."tenantId" IS NOT NULL ${scopeSql(scope)}
    GROUP BY a."tenantId"`

  return new Map(
    rows.map(row => [
      row.id,
      { ...countsFromRow(row), interactingUsers: toNumber(row.interactingUsers), lastAt: row.lastAt }
    ])
  )
}

async function activeUsersByWorkspace(period, scope) {
  const rows = await prisma.$queryRaw`
    SELECT d."workspaceId" AS "id", COUNT(DISTINCT d."userId")::int AS "count"
    FROM "UserActivityDay" d
    WHERE d."day" BETWEEN ${period.from}::date AND ${period.to}::date AND d."workspaceId" IS NOT NULL
      ${activityScopeSql(scope)}
    GROUP BY 1`

  return new Map(rows.map(row => [row.id, toNumber(row.count)]))
}

async function activeDaysByUser(period, scope) {
  const rows = await prisma.$queryRaw`
    SELECT d."userId" AS "id", COUNT(*)::int AS "days", to_char(MAX(d."day"), 'YYYY-MM-DD') AS "lastDay"
    FROM "UserActivityDay" d
    WHERE d."day" BETWEEN ${period.from}::date AND ${period.to}::date ${activityScopeSql(scope)}
    GROUP BY 1`

  return new Map(rows.map(row => [row.id, { days: toNumber(row.days), lastDay: row.lastDay }]))
}

// Ações por usuário, filtradas pelo workspace de origem do usuário (não pelo do item)
async function countsByUser(period, { workspaceIds, adminIds, privateIds }) {
  const rows = await prisma.$queryRaw`
    SELECT a."userId" AS "id", ${filterCountsSql}
    FROM "AuditLog" a
    JOIN "User" u ON u."id" = a."userId"
    WHERE ${inPeriodSql(period)} AND ${actionsSql(ALL_ACTIONS)}
      ${inWorkspacesSql('u."workspaceId"', workspaceIds)}
      ${notPrivateSql('u."workspaceId"', privateIds)} ${notPrivateSql('a."tenantId"', privateIds)}
      ${adminIds.length ? Prisma.sql`AND a."userId" <> ALL(${adminIds}::text[])` : Prisma.empty}
    GROUP BY 1`

  return new Map(rows.map(row => [row.id, countsFromRow(row)]))
}

// ── Nomes ─────

async function resolveNames({ dashboardIds, formIds, fileIds }) {
  const [dashboards, forms, files, workspaces] = await Promise.all([
    dashboardIds.length
      ? prisma.dashboard.findMany({ where: { id: { in: dashboardIds } }, select: { id: true, title: true } })
      : [],
    formIds.length ? prisma.form.findMany({ where: { id: { in: formIds } }, select: { id: true, title: true } }) : [],
    fileIds.length
      ? prisma.documentFile.findMany({
          where: { id: { in: fileIds } },
          select: { id: true, name: true, mimeType: true, folder: { select: { name: true } } }
        })
      : [],
    prisma.workspace.findMany({
      where: { isPrivate: false },
      select: { id: true, name: true },
      orderBy: { name: 'asc' }
    })
  ])

  return {
    dashboards: new Map(dashboards.map(d => [d.id, d.title])),
    forms: new Map(forms.map(f => [f.id, f.title])),
    files: new Map(files.map(f => [f.id, f])),
    workspaces
  }
}

const withName = (row, name, workspaceNames) => ({
  ...row,
  name: name ?? row.loggedName ?? row.id,
  deleted: name == null,
  workspaceName: row.tenantId ? (workspaceNames.get(row.tenantId) ?? '(excluído)') : null
})

// ── Frequência ─────

/** Dias úteis (segunda a sexta) do período */
const weekdaysIn = (from, days) =>
  Array.from({ length: days }, (_, i) => new Date(`${addDays(from, i)}T12:00:00Z`).getUTCDay()).filter(
    d => d !== 0 && d !== 6
  ).length

/**
 * Média de dias com uso por semana, sobre os dias úteis do período: quem usa todo dia útil fica em 5,0 em qualquer
 * período (7, 30 ou 90 dias). Uso no fim de semana pode passar de 5.
 */
const perWeek = (days, weekdays) => (weekdays ? (days * 5) / weekdays : days * 5)

// Limites no arredondamento do rótulo: 4,5 já conta como 5 dias
export const FREQUENCY_BUCKETS = [
  { key: 'daily', label: 'Todo dia útil (5 dias por semana)', min: 4.5 },
  { key: 'frequent', label: '3 a 4 dias por semana', min: 2.5 },
  { key: 'weekly', label: '1 a 2 dias por semana', min: 0.5 },
  { key: 'occasional', label: 'Menos de 1 dia por semana', min: 0 }
]

// Usuário com ações mas sem dia registrado (histórico de antes do UserActivityDay) conta como ocasional
const frequencyOf = (days, weekdays) => {
  if (!days) return 'occasional'
  const week = perWeek(days, weekdays)

  return FREQUENCY_BUCKETS.find(bucket => week >= bucket.min)?.key ?? 'occasional'
}

// ── Relatório ─────

/** ids dos workspaces privados (fora do relatório) */
export const listPrivateWorkspaceIds = async () =>
  (await prisma.workspace.findMany({ where: { isPrivate: true }, select: { id: true } })).map(w => w.id)

export async function buildUsageReport({ from, to, workspaceIds, includeAdmins }) {
  const period = periodOf(from, to)
  const previousTo = addDays(from, -1)
  const previous = periodOf(addDays(previousTo, -(period.days - 1)), previousTo)

  const adminUsers = includeAdmins
    ? []
    : await prisma.user.findMany({ where: { role: { in: HIGH_ADMIN_ROLES } }, select: { id: true } })

  const privateIds = await listPrivateWorkspaceIds()
  const scope = { workspaceIds, adminIds: adminUsers.map(u => u.id), privateIds }

  // Usuário sem workspace (superAdmin, convidado) continua; quem é de workspace privado sai
  const publicUserWhere = privateIds.length
    ? { OR: [{ workspaceId: null }, { workspaceId: { notIn: privateIds } }] }
    : {}

  const userWhere = {
    status: 'active',
    ...(workspaceIds.length ? { workspaceId: { in: workspaceIds } } : publicUserWhere),
    ...(includeAdmins ? {} : { role: { notIn: HIGH_ADMIN_ROLES } })
  }

  const contentWhere = workspaceIds.length ? { workspaceId: { in: workspaceIds } } : { workspace: { isPrivate: false } }

  const [
    current,
    before,
    activeUsers,
    activeUsersBefore,
    series,
    heatmap,
    dashboardsTop,
    formsTop,
    filesViewedTop,
    filesDownloadedTop,
    workspaceCounts,
    workspaceActive,
    userDays,
    userCounts,
    users,
    totals
  ] = await Promise.all([
    countsByGroup(period, scope),
    countsByGroup(previous, scope),
    activeUserCount(period, scope),
    activeUserCount(previous, scope),
    dailySeries(period, scope),
    hourlyHeatmap(period, scope),
    topEntities(period, scope, { entityType: 'dashboard', actions: USAGE_ACTIONS.dashboardView }),
    topForms(period, scope),
    topEntities(period, scope, { entityType: 'document_file', actions: USAGE_ACTIONS.fileView }),
    topEntities(period, scope, { entityType: 'document_file', actions: USAGE_ACTIONS.fileDownload }),
    countsByWorkspace(period, scope),
    activeUsersByWorkspace(period, scope),
    activeDaysByUser(period, scope),
    countsByUser(period, scope),
    prisma.user.findMany({
      where: userWhere,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        workspaceId: true,
        lastActivityAt: true,
        lastLoginAt: true
      }
    }),
    Promise.all([
      prisma.dashboard.count({ where: contentWhere }),
      prisma.form.count({ where: contentWhere }),
      prisma.documentFile.count({ where: contentWhere })
    ])
  ])

  // Itens que ainda existem e foram usados no período ("8 de 14 dashboards"); o nome da tabela é fixo, nunca da URL
  const [distinctDashboards, distinctForms, distinctFiles] = await Promise.all(
    [
      [USAGE_ACTIONS.dashboardView, 'dashboard', '"Dashboard"'],
      [[...USAGE_ACTIONS.formView, ...USAGE_ACTIONS.formSubmit], 'form', '"Form"'],
      [[...USAGE_ACTIONS.fileView, ...USAGE_ACTIONS.fileDownload], 'document_file', '"DocumentFile"']
    ].map(async ([actions, entityType, table]) => {
      const [row] = await prisma.$queryRaw`
        SELECT COUNT(DISTINCT a."entityId")::int AS "count"
        FROM "AuditLog" a
        WHERE ${inPeriodSql(period)} AND ${actionsSql(actions)} AND a."entityType" = ${entityType} ${scopeSql(scope)}
          AND EXISTS (SELECT 1 FROM ${Prisma.raw(table)} t WHERE t."id" = a."entityId")`

      return toNumber(row?.count)
    })
  )

  // Uploads por usuário: quem mais cria documentos
  const creators = await prisma.$queryRaw`
    SELECT a."userId" AS "id", COUNT(*)::int AS "total", MAX(a."createdAt") AS "lastAt"
    FROM "AuditLog" a
    JOIN "User" u ON u."id" = a."userId"
    WHERE ${inPeriodSql(period)} AND ${actionsSql(USAGE_ACTIONS.fileCreate)} ${scopeSql(scope)}
      ${notPrivateSql('u."workspaceId"', privateIds)}
    GROUP BY 1
    ORDER BY "total" DESC
    LIMIT ${TOP_LIMIT}`

  const names = await resolveNames({
    dashboardIds: dashboardsTop.map(r => r.id),
    formIds: formsTop.map(r => r.id),
    fileIds: [...new Set([...filesViewedTop, ...filesDownloadedTop].map(r => r.id))]
  })

  const workspaceNames = new Map(names.workspaces.map(w => [w.id, w.name]))

  // Usuários que aparecem nos rankings mas estão fora de `users` (inativos, pendentes ou de outro escopo)
  const knownUsers = new Map(users.map(u => [u.id, u]))

  const missingUserIds = [...new Set([...creators.map(c => c.id), ...userDays.keys()])].filter(
    id => !knownUsers.has(id)
  )

  if (missingUserIds.length) {
    const extra = await prisma.user.findMany({
      where: { id: { in: missingUserIds } },
      select: { id: true, name: true, email: true, role: true, workspaceId: true, lastActivityAt: true }
    })

    extra.forEach(u => knownUsers.set(u.id, { ...u, outOfScope: true }))
  }

  const userLabel = u => ({
    id: u.id,
    name: u.name || u.email || u.id,
    email: u.email,
    role: u.role,
    workspaceName: u.workspaceId ? (workspaceNames.get(u.workspaceId) ?? '(excluído)') : null
  })

  const weekdays = weekdaysIn(period.from, period.days)

  // Ranking de usuários (assiduidade): dias ativos, depois volume de ações
  const userRows = [...new Set([...userDays.keys(), ...userCounts.keys()])]
    .map(id => knownUsers.get(id))
    .filter(Boolean)
    .map(u => {
      const activity = userDays.get(u.id) ?? { days: 0, lastDay: null }
      const counts = userCounts.get(u.id) ?? emptyCounts()

      return {
        ...userLabel(u),
        activeDays: activity.days,
        daysPerWeek: Number(perWeek(activity.days, weekdays).toFixed(1)),
        frequency: frequencyOf(activity.days, weekdays),
        actions: useTotal(counts),
        dashboards: counts.dashboardView,
        forms: counts.formSubmit,
        documents: counts.fileView + counts.fileDownload + counts.fileCreate,
        lastActivityAt: u.lastActivityAt
      }
    })
    .sort((a, b) => b.activeDays - a.activeDays || b.actions - a.actions)

  // Distribuição de frequência dos usuários do escopo (só ativos no período)
  const frequency = FREQUENCY_BUCKETS.map(bucket => ({
    ...bucket,
    count: userRows.filter(u => u.frequency === bucket.key).length
  }))

  // Sem uso no período: usuários ativos (status) do escopo sem nenhum dia de atividade
  const idle = users.filter(u => !userDays.has(u.id) && !userCounts.has(u.id))

  const idleUsers = idle
    .sort((a, b) => (a.lastActivityAt?.getTime() ?? 0) - (b.lastActivityAt?.getTime() ?? 0))
    .slice(0, USER_LIMIT)
    .map(u => ({ ...userLabel(u), lastActivityAt: u.lastActivityAt ?? u.lastLoginAt }))

  // Por organização
  const usersByWorkspace = users.reduce(
    (map, u) => map.set(u.workspaceId, (map.get(u.workspaceId) ?? 0) + 1),
    new Map()
  )

  const workspaces = names.workspaces
    .filter(w => !workspaceIds.length || workspaceIds.includes(w.id))
    .map(w => {
      const counts = workspaceCounts.get(w.id) ?? { ...emptyCounts(), interactingUsers: 0, lastAt: null }

      return {
        id: w.id,
        name: w.name,
        totalUsers: usersByWorkspace.get(w.id) ?? 0,
        activeUsers: workspaceActive.get(w.id) ?? 0,
        dashboardViews: counts.dashboardView,
        formViews: counts.formView,
        formSubmits: counts.formSubmit,
        formErrors: counts.formError,
        fileViews: counts.fileView,
        fileDownloads: counts.fileDownload,
        fileCreates: counts.fileCreate,
        totalActions: useTotal(counts),
        lastAt: counts.lastAt
      }
    })
    .sort((a, b) => b.totalActions - a.totalActions || b.activeUsers - a.activeUsers || a.name.localeCompare(b.name))

  const [dashboardCount, formCount, fileCount] = totals

  return {
    period: { from: period.from, to: period.to, days: period.days },
    previousPeriod: { from: previous.from, to: previous.to },
    filters: { workspaceIds, includeAdmins },
    // Opções do filtro "Workspaces" (sem os privados)
    workspaceOptions: names.workspaces,
    summary: {
      totalUsers: users.length,
      activeUsers,
      activeUsersBefore,
      counts: current,
      countsBefore: before,
      content: {
        dashboards: { total: dashboardCount, used: distinctDashboards },
        forms: { total: formCount, used: distinctForms },
        files: { total: fileCount, used: distinctFiles }
      }
    },
    series,
    heatmap,
    workspaces,
    top: {
      dashboards: dashboardsTop.map(r => withName(r, names.dashboards.get(r.id), workspaceNames)),
      forms: formsTop.map(r => withName(r, names.forms.get(r.id), workspaceNames)),
      filesViewed: filesViewedTop.map(r => withName(r, names.files.get(r.id)?.name, workspaceNames)),
      filesDownloaded: filesDownloadedTop.map(r => withName(r, names.files.get(r.id)?.name, workspaceNames)),
      creators: creators
        .map(c => ({ c, u: knownUsers.get(c.id) }))
        .filter(({ u }) => u)
        .map(({ c, u }) => ({ ...userLabel(u), total: toNumber(c.total), lastAt: c.lastAt }))
    },
    users: {
      ranking: userRows.slice(0, USER_LIMIT),
      rankingTotal: userRows.length,
      frequency,
      idle: idleUsers,
      idleTotal: idle.length
    }
  }
}
