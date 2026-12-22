-- Devolução que o provedor recusa ou ainda processa passa a ter estado próprio, com motivo e
-- controle de tentativas. O lembrete marca que a cliente já foi avisada do fim do prazo.
ALTER TYPE "PaymentStatus" ADD VALUE 'REEMBOLSO_PROCESSANDO';
ALTER TYPE "PaymentStatus" ADD VALUE 'REEMBOLSO_RECUSADO';

ALTER TABLE "payments" ADD COLUMN "reembolsoMotivo" TEXT;
ALTER TABLE "payments" ADD COLUMN "reembolsoTentativas" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "payments" ADD COLUMN "reembolsoTentadoEm" TIMESTAMP(3);

ALTER TABLE "bookings" ADD COLUMN "lembretePagamentoEm" TIMESTAMP(3);
