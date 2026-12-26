import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import {
  acessoAcabando,
  assinaturaDaProfissional,
  cobrancaJaValendo,
  descontoAnualPct,
  economiaAnualCentavos,
  estaEmDia,
  inicioDaCobranca,
  LISTA_PLANOS,
  PLANOS,
} from "@/lib/assinaturas";
import { formatBRL, formatData, formatDiaLocal } from "@/lib/format";
import { EscolhaDePlano } from "./escolha-de-plano";
import { Badge } from "@/components/ui/badge";
import { ActionForm } from "@/components/action-form";
import { cancelarAssinatura, trocarFormaDaMensalidade } from "@/lib/assinaturas/actions";
import { getSettingNumber } from "@/lib/settings";

export const metadata: Metadata = { title: "Plano" };

export default async function AssinaturaPage() {
  const user = await requireRole("PROFISSIONAL");
  const perfil = await db.professionalProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, repassePixChave: true },
  });
  if (!perfil) return null;

  const assinatura = await assinaturaDaProfissional(perfil.id);
  const emDia = estaEmDia(assinatura);
  const exigindo = await cobrancaJaValendo();
  const inicio = await inicioDaCobranca();
  // Fora dessas situações, link guardado é de fatura já paga ou de plano encerrado.
  const temFatura =
    !!assinatura &&
    assinatura.status !== "CANCELADA" &&
    !!(assinatura.pixCopiaCola || assinatura.checkoutUrl) &&
    (assinatura.status === "PENDENTE" || !assinatura.ativaAte || acessoAcabando(assinatura.ativaAte));
  const taxaPct = await getSettingNumber("TAXA_PLATAFORMA_PCT", 15);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="titulo-secao text-2xl text-marinho-900">Seu plano</h1>
        <p className="mt-2 max-w-2xl leading-relaxed text-areia-600">
          A mensalidade é o que mantém seu perfil recebendo ofertas. O valor do serviço continua
          sendo seu: a comissão padrão da plataforma é {taxaPct}% de cada diária — alguns tipos de
          serviço e regiões têm percentual próprio, e cada oferta mostra quanto você recebe antes
          de aceitar. O resto vai por Pix para a sua chave
          depois que o serviço é concluído.
        </p>
      </header>

      {/* Situação atual ----------------------------------------------------- */}
      <section className="rounded-cartao border border-areia-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-areia-600">Situação</p>
            <p className="titulo-secao mt-1 text-xl text-marinho-900">
              {assinatura ? PLANOS[assinatura.plano].nome : "Sem plano"}
            </p>
          </div>
          <Badge cor={emDia ? "verde" : "amarelo"}>
            {emDia ? "Em dia" : assinatura?.status === "PENDENTE" ? "Aguardando pagamento" : "Sem acesso"}
          </Badge>
        </div>

        {assinatura?.ativaAte && (
          <p className="mt-4 text-sm text-areia-600">
            Acesso pago até <strong>{formatDiaLocal(assinatura.ativaAte)}</strong>.
          </p>
        )}

        {!emDia && !exigindo && (
          <p className="mt-4 rounded-botao bg-areia-50 p-3 text-sm leading-relaxed text-areia-700">
            Você continua recebendo ofertas normalmente até{" "}
            <strong>{formatData(inicio)}</strong>. A partir dessa data, só quem estiver com o plano
            em dia entra na fila.
          </p>
        )}

        {!emDia && exigindo && (
          <p className="mt-4 rounded-botao bg-laranja-50 p-3 text-sm leading-relaxed text-laranja-700">
            Sem plano em dia seu perfil não entra na fila de ofertas.{" "}
            {temFatura ? "Pague a cobrança abaixo" : "Assine abaixo"} para voltar a receber serviços.
          </p>
        )}

        {/* A plataforma não abre conta nenhuma para ela: o repasse cai na chave Pix do
            cadastro. Sem chave não há para onde mandar, e ela não entra na fila. */}
        {!perfil.repassePixChave && (
          <p className="mt-3 rounded-botao bg-laranja-50 p-3 text-sm leading-relaxed text-laranja-700">
            Falta a sua <strong>chave Pix</strong>. É nela que o pagamento dos serviços cai, e sem
            ela seu perfil não entra na fila de ofertas. Fale com a equipe para cadastrar.
          </p>
        )}

        {/* Cobrança em aberto ---------------------------------------------- */}
        {temFatura && (
          <div className="mt-5 rounded-botao border border-marinho-200 bg-marinho-50 p-4">
            <p className="text-sm font-medium text-marinho-900">
              Cobrança em aberto: {formatBRL(assinatura.valorCentavos)}
            </p>
            {emDia && assinatura.status !== "PENDENTE" && (
              <p className="mt-1 text-sm leading-relaxed text-marinho-800">
                É a do próximo mês. Pagar antes não encurta o período atual.
              </p>
            )}
            {assinatura.checkoutUrl && (
              <a
                href={assinatura.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block text-sm font-medium text-marinho-700 underline underline-offset-2"
              >
                Abrir a fatura para pagar
              </a>
            )}
            {assinatura.pixCopiaCola && (
              <div className="mt-3">
                <p className="text-xs text-marinho-800">Pix copia e cola:</p>
                <code className="mt-1 block overflow-x-auto rounded bg-white p-2 text-xs text-areia-800">
                  {assinatura.pixCopiaCola}
                </code>
              </div>
            )}
          </div>
        )}

        {assinatura?.plano === "MENSAL" && assinatura.status !== "CANCELADA" && (
          <div className="mt-5">
            <p className="text-sm text-areia-600">
              Forma de pagamento: <strong>{assinatura.metodo === "CARTAO" ? "cartão de crédito" : "Pix"}</strong>
            </p>
            <ActionForm
              key={assinatura.metodo}
              action={trocarFormaDaMensalidade}
              className="mt-2"
              submitLabel={assinatura.metodo === "CARTAO" ? "Pagar com Pix" : "Pagar com cartão de crédito"}
              pendingLabel="Trocando…"
              variant="outline"
              size="sm"
            >
              <input type="hidden" name="metodo" value={assinatura.metodo === "CARTAO" ? "PIX" : "CARTAO"} />
            </ActionForm>
          </div>
        )}

        {assinatura && assinatura.status !== "CANCELADA" && (
          <ActionForm
            action={cancelarAssinatura}
            className="mt-5"
            submitLabel="Cancelar plano"
            pendingLabel="Cancelando…"
            variant="outline"
            size="sm"
            confirm="Cancelar o plano? Você recebe ofertas até o fim do período já pago."
          />
        )}
      </section>

      {/* Escolha do plano --------------------------------------------------- */}
      <section className="rounded-cartao border border-areia-200 bg-white p-5 sm:p-6">
        <h2 className="titulo-secao text-lg text-marinho-900">
          {assinatura ? "Trocar de plano" : "Escolher um plano"}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-areia-600">
          No anual você paga {descontoAnualPct()}% a menos por mês e economiza{" "}
          {formatBRL(economiaAnualCentavos())} no ano, no cartão de crédito: à vista ou em 12 parcelas. O
          mensal é cobrado mês a mês, no cartão ou no Pix, e você cancela quando quiser.
        </p>
        <EscolhaDePlano planos={LISTA_PLANOS} atual={assinatura?.plano ?? null} />
      </section>
    </div>
  );
}
