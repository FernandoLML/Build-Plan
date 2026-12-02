-- Membros da obra (Docs/plano-membros-obra.md): outros usuários com papel por obra.
-- O dono continua em obra.usuario_id, então nenhum dado existente é migrado.
-- O log passa a aceitar autor nulo: ao excluir a conta, o histórico das obras
-- de outras pessoas fica, sem o vínculo com o autor (ON DELETE SET NULL).

-- DropForeignKey
ALTER TABLE "log_rastreabilidade" DROP CONSTRAINT "log_rastreabilidade_usuario_id_fkey";

-- AlterTable
ALTER TABLE "log_rastreabilidade" ALTER COLUMN "usuario_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "obra_membro" (
    "id" TEXT NOT NULL,
    "obra_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "papel" "PapelUsuario" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "obra_membro_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "obra_membro_usuario_id_idx" ON "obra_membro"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "obra_membro_obra_id_usuario_id_key" ON "obra_membro"("obra_id", "usuario_id");

-- AddForeignKey
ALTER TABLE "obra_membro" ADD CONSTRAINT "obra_membro_obra_id_fkey" FOREIGN KEY ("obra_id") REFERENCES "obra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obra_membro" ADD CONSTRAINT "obra_membro_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "log_rastreabilidade" ADD CONSTRAINT "log_rastreabilidade_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

