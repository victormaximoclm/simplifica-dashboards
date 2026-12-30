import { logger } from '@/libs/logger'
import { prisma } from '@/libs/prisma'

const DEFAULT_MIN_INTERVAL_MINUTES = 2

/**
 * Atualiza lastActivityAt (no máximo uma vez a cada minIntervalMinutes) e marca o dia como ativo em UserActivityDay
 * (fuso America/Sao_Paulo), que alimenta a frequência do Relatório de Uso. Falha aqui nunca derruba a sessão.
 */
export async function touchUserActivity(userId, minIntervalMinutes = DEFAULT_MIN_INTERVAL_MINUTES) {
  if (!userId) return

  const now = new Date()
  const cutoff = new Date(now.getTime() - minIntervalMinutes * 60 * 1000)

  const { count } = await prisma.user.updateMany({
    where: {
      id: userId,
      OR: [{ lastActivityAt: null }, { lastActivityAt: { lt: cutoff } }]
    },
    data: { lastActivityAt: now }
  })

  if (!count) return

  try {
    await prisma.$executeRaw`
      INSERT INTO "UserActivityDay" ("userId", "day", "workspaceId")
      SELECT "id", (now() AT TIME ZONE 'America/Sao_Paulo')::date, "workspaceId" FROM "User" WHERE "id" = ${userId}
      ON CONFLICT DO NOTHING`
  } catch (error) {
    logger.error('user-activity-day-write-failed', { userId, error: error.message })
  }
}
