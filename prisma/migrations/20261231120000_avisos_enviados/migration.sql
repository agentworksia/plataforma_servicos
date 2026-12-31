-- Registro de cada aviso por e-mail e WhatsApp, para o painel mostrar se saiu e se chegou. Só acrescenta.
CREATE TYPE "CanalAviso" AS ENUM ('EMAIL', 'WHATSAPP');

CREATE TABLE "avisos_enviados" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT,
    "canal" "CanalAviso" NOT NULL,
    "tipo" TEXT,
    "destino" TEXT,
    "status" "StatusMensagem" NOT NULL,
    "externoId" TEXT,
    "codigo" INTEGER,
    "motivo" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avisos_enviados_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "avisos_enviados_externoId_key" ON "avisos_enviados"("externoId");
CREATE INDEX "avisos_enviados_bookingId_criadoEm_idx" ON "avisos_enviados"("bookingId", "criadoEm");
CREATE INDEX "avisos_enviados_status_criadoEm_idx" ON "avisos_enviados"("status", "criadoEm");

ALTER TABLE "avisos_enviados" ADD CONSTRAINT "avisos_enviados_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sem política nenhuma: a API pública do Supabase não lê a tabela. O site entra pelo dono.
ALTER TABLE "avisos_enviados" ENABLE ROW LEVEL SECURITY;
