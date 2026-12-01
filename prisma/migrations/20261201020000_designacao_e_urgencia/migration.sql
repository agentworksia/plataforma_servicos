-- Designação direta pelo admin: a profissional confirma o recebimento ou recusa dentro
-- do prazo. Recusa de serviço já pago devolve o serviço à fila marcado como urgente.
ALTER TABLE "bookings"
  ADD COLUMN "designadoEm" TIMESTAMP(3),
  ADD COLUMN "recusaAte" TIMESTAMP(3),
  ADD COLUMN "recebimentoConfirmadoEm" TIMESTAMP(3),
  ADD COLUMN "urgente" BOOLEAN NOT NULL DEFAULT false;
