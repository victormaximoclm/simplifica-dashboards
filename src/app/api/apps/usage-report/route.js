export const runtime = 'nodejs'

import { getServerSession } from 'next-auth'

import { authOptions } from '@/libs/auth'
import { getRequestId, jsonWithRequestId, logger } from '@/libs/logger'
import { buildUsageReport, listPrivateWorkspaceIds, parseUsageReportParams } from '@/libs/usageReport'
import { canViewUsageReport } from '@/libs/usageReportAccess'

// GET /api/apps/usage-report?from=AAAA-MM-DD&to=AAAA-MM-DD&workspaceIds=id1,id2&includeAdmins=1
export async function GET(req) {
  const requestId = getRequestId(req)
  const session = await getServerSession(authOptions)

  if (!session) return jsonWithRequestId({ message: 'Não autorizado' }, { status: 401, requestId })

  if (!(await canViewUsageReport(session))) {
    return jsonWithRequestId({ message: 'Acesso negado' }, { status: 403, requestId })
  }

  const parsed = parseUsageReportParams(new URL(req.url).searchParams)

  if (!parsed.ok) return jsonWithRequestId({ message: parsed.message }, { status: 400, requestId })

  // Workspace privado não entra no relatório, nem filtrado
  const privateIds = await listPrivateWorkspaceIds()

  if (parsed.params.workspaceIds.some(id => privateIds.includes(id))) {
    return jsonWithRequestId({ message: 'Workspace não disponível no relatório' }, { status: 400, requestId })
  }

  try {
    const startedAt = Date.now()
    const report = await buildUsageReport(parsed.params)

    logger.info('usage-report-built', {
      requestId,
      userId: session.user.id,
      ...parsed.params,
      durationMs: Date.now() - startedAt
    })

    return jsonWithRequestId(report, { requestId })
  } catch (error) {
    logger.error('usage-report-error', { requestId, error: error.message })

    return jsonWithRequestId({ message: 'Não foi possível gerar o relatório' }, { status: 500, requestId })
  }
}
