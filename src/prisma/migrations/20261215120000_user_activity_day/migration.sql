-- CreateTable
CREATE TABLE "UserActivityDay" (
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "workspaceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserActivityDay_pkey" PRIMARY KEY ("userId","day")
);

-- CreateIndex
CREATE INDEX "UserActivityDay_day_idx" ON "UserActivityDay"("day");

-- CreateIndex
CREATE INDEX "UserActivityDay_workspaceId_day_idx" ON "UserActivityDay"("workspaceId", "day");

-- AddForeignKey
ALTER TABLE "UserActivityDay" ADD CONSTRAINT "UserActivityDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Histórico: dias com qualquer evento do usuário no AuditLog (createdAt é UTC; o dia é o de São Paulo)
INSERT INTO "UserActivityDay" ("userId", "day", "workspaceId")
SELECT DISTINCT a."userId", ((a."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date, u."workspaceId"
FROM "AuditLog" a
JOIN "User" u ON u."id" = a."userId"
WHERE a."userId" IS NOT NULL
ON CONFLICT DO NOTHING;
