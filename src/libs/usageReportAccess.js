import { prisma } from '@/libs/prisma'
import { isHighAdmin } from '@/utils/roleHelpers'

/**
 * Relatório de Uso: só superAdmin e subAdmin. O papel vem do banco (o JWT guarda o papel até o próximo login, então
 * quem foi rebaixado perderia o acesso só 30 dias depois). Diferente do SuperAdminGuard, que também deixa passar
 * quem tem a permissão de compartilhar formulários.
 */
export async function canViewUsageReport(session) {
  if (!session?.user?.id || !isHighAdmin(session.user.role)) return false

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, status: true } })

  return !!user && user.status === 'active' && isHighAdmin(user.role)
}
