-- Quem respondeu PARAR ao WhatsApp automático. Só acrescenta coluna.
ALTER TABLE "users" ADD COLUMN "whatsappRecusadoEm" TIMESTAMP(3);
