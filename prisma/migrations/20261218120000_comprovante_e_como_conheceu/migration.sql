-- Cadastro passa a pedir "como nos conheceu" (cliente e profissional) e comprovante de
-- residência da cliente. Só colunas novas e anuláveis: quem já tem conta segue válido.
CREATE TYPE "ComoConheceu" AS ENUM ('INSTAGRAM', 'TIKTOK', 'INDICACAO', 'GOOGLE', 'OUTROS');

ALTER TABLE "users" ADD COLUMN "comoConheceu" "ComoConheceu";

ALTER TABLE "client_profiles" ADD COLUMN "comprovanteResidenciaPath" TEXT;
ALTER TABLE "client_profiles" ADD COLUMN "comprovanteResidenciaNome" TEXT;
ALTER TABLE "client_profiles" ADD COLUMN "comprovanteResidenciaEm" TIMESTAMP(3);
