-- Conversas do atendimento pelo WhatsApp. Só acrescenta tabelas.
CREATE TYPE "StatusMensagem" AS ENUM ('ENVIADA', 'ENTREGUE', 'LIDA', 'FALHOU');

CREATE TABLE "conversas_whatsapp" (
    "id" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "nomePerfil" TEXT,
    "naoLidas" INTEGER NOT NULL DEFAULT 0,
    "ultimaRecebidaEm" TIMESTAMP(3) NOT NULL,
    "ultimaMensagemEm" TIMESTAMP(3) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversas_whatsapp_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mensagens_whatsapp" (
    "id" TEXT NOT NULL,
    "conversaId" TEXT NOT NULL,
    "waId" TEXT,
    "autor" TEXT,
    "texto" TEXT NOT NULL,
    "status" "StatusMensagem",
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensagens_whatsapp_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "conversas_whatsapp_telefone_key" ON "conversas_whatsapp"("telefone");
CREATE INDEX "conversas_whatsapp_ultimaMensagemEm_idx" ON "conversas_whatsapp"("ultimaMensagemEm");
CREATE UNIQUE INDEX "mensagens_whatsapp_waId_key" ON "mensagens_whatsapp"("waId");
CREATE INDEX "mensagens_whatsapp_conversaId_criadoEm_idx" ON "mensagens_whatsapp"("conversaId", "criadoEm");

ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "conversas_whatsapp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sem política nenhuma: a API pública do Supabase não lê conversas. O site entra pelo dono das tabelas.
ALTER TABLE "conversas_whatsapp" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mensagens_whatsapp" ENABLE ROW LEVEL SECURITY;
