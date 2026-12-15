-- P1-5: carimbo da última troca de senha. Vai no JWT no login; o callback de sessão
-- derruba qualquer token emitido antes deste instante, fazendo o reset encerrar sessões.
ALTER TABLE "users" ADD COLUMN "senhaAlteradaEm" TIMESTAMP(3);
