import { getServerSession } from 'next-auth'

import { authOptions } from '@/libs/auth'
import { canViewUsageReport } from '@/libs/usageReportAccess'
import NotAuthorized from '@views/NotAuthorized'
import UsageReportView from '@views/apps/usage-report'

// Relatório de Uso: só superAdmin e subAdmin (a API confere de novo)
const UsageReportPage = async () => {
  const session = await getServerSession(authOptions)

  if (!(await canViewUsageReport(session))) return <NotAuthorized />

  return <UsageReportView />
}

export default UsageReportPage
