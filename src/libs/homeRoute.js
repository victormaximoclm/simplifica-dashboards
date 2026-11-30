import { cookies } from 'next/headers'

import { prisma } from '@/libs/prisma'
import { isHighAdmin } from '@/utils/roleHelpers'
import { buildFormListWhereForRole, getUserFormContext } from '@/libs/formAccess'
import { resolveFormWorkspaceId } from '@/libs/formWorkspace'
import { resolveDocumentsWorkspace } from '@/libs/documentAccess'
import { getDocumentViewer } from '@/libs/documentGrants'

/**
 * Página inicial do usuário: o primeiro módulo do workspace com conteúdo que ele pode ver, nesta ordem:
 * dashboard → formulários → documentos. Cada verificação usa a mesma regra de acesso da página de destino,
 * para nunca mandar o usuário a uma tela vazia quando existe conteúdo em outro módulo.
 * Retorna o caminho sem idioma (ex.: '/forms') ou null quando não há nada disponível.
 */
export async function resolveHomePath(session) {
  const dashboardId = await findFirstDashboardId(session)

  if (dashboardId) return `/dashboards/view/${dashboardId}`

  if (await hasVisibleForms(session)) return '/forms'

  if (await hasVisibleDocuments(session)) return '/documents'

  return null
}

async function getActiveWorkspaceCookie() {
  const cookieStore = await cookies()

  return cookieStore.get('activeWorkspaceId')?.value || null
}

/** Primeiro dashboard (mais antigo) que o usuário pode ver no workspace ativo, ou null */
export async function findFirstDashboardId(session) {
  const userRole = session.user.role
  let where = {}

  if (isHighAdmin(userRole)) {
    // High admins: workspace ativo do cookie ou, sem ele, o primeiro workspace
    const activeWsId = await getActiveWorkspaceCookie()

    if (activeWsId) {
      where = { workspaceId: activeWsId }
    } else {
      const firstWorkspace = await prisma.workspace.findFirst({ orderBy: { name: 'asc' }, select: { id: true } })

      if (firstWorkspace) where = { workspaceId: firstWorkspace.id }
    }
  } else if (userRole === 'admin') {
    where = { workspaceId: session.user.workspaceId }
  } else {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { customRoleId: true }
    })

    if (!user?.customRoleId) return null

    where = {
      workspaceId: session.user.workspaceId,
      allowedRoles: { some: { customRoleId: user.customRoleId } }
    }
  }

  const firstDashboard = await prisma.dashboard.findFirst({
    where,
    orderBy: { createdAt: 'asc' },
    select: { id: true }
  })

  return firstDashboard?.id ?? null
}

/** Mesma regra da página /forms */
async function hasVisibleForms(session) {
  const userRole = session.user.role
  let workspaceId = null
  let ctx = {}

  if (isHighAdmin(userRole)) {
    workspaceId = await resolveFormWorkspaceId(session)
  } else if (userRole === 'admin') {
    workspaceId = session.user.workspaceId
  } else {
    ctx = await getUserFormContext(session.user.id)
    workspaceId = ctx.workspaceId
  }

  if (!workspaceId) return false

  const where = await buildFormListWhereForRole(userRole, workspaceId, ctx)
  const form = await prisma.form.findFirst({ where, select: { id: true } })

  return !!form
}

/** Mesma regra da listagem de /api/documents: alguma pasta ou arquivo visível no workspace */
async function hasVisibleDocuments(session) {
  const requestedWorkspaceId = isHighAdmin(session.user.role) ? await getActiveWorkspaceCookie() : null
  const access = await resolveDocumentsWorkspace(session, requestedWorkspaceId, 'view')

  if (!access.ok) return false

  const { workspace } = access
  const viewer = await getDocumentViewer(session.user, workspace)

  if (viewer.mode === 'none') return false

  const [folder, file] = await Promise.all([
    prisma.documentFolder.findFirst({
      where: { AND: [{ workspaceId: workspace.id }, viewer.folderWhere()] },
      select: { id: true }
    }),
    prisma.documentFile.findFirst({
      where: { AND: [{ workspaceId: workspace.id }, viewer.fileWhere()] },
      select: { id: true }
    })
  ])

  return !!(folder || file)
}
