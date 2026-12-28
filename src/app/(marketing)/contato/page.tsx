import type { Metadata } from "next";
import { ATENDIMENTO, linkAtendimento, MARCA } from "@/lib/marca";

export const metadata: Metadata = {
  title: "Contato",
  description: `Fale com a ${MARCA.nome} por ${ATENDIMENTO.canal}: ${ATENDIMENTO.endereco}.`,
};

export default function ContatoPage() {
  return (
    <article className="space-y-4 text-areia-700">
      <h1 className="titulo text-3xl text-marinho-900">Fale com a gente</h1>
      <p>
        Dúvida antes de agendar, problema durante um serviço, pedido sobre seus dados: é por aqui.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {ATENDIMENTO.whatsapp && (
          <a
            href={linkAtendimento(`Olá! Vim pelo site da ${MARCA.nome}.`)}
            target="_blank"
            rel="noreferrer"
            className="rounded-cartao border border-areia-200 bg-white p-5 transition hover:border-marinho-400"
          >
            <h2 className="titulo-secao text-lg text-marinho-900">WhatsApp</h2>
            <p className="mt-1 numeros text-areia-800">{ATENDIMENTO.whatsapp.exibicao}</p>
            <p className="mt-2 text-sm text-areia-600">Atendimento {ATENDIMENTO.horario}.</p>
          </a>
        )}

        <a
          href={`mailto:${MARCA.contato.email}`}
          className="rounded-cartao border border-areia-200 bg-white p-5 transition hover:border-marinho-400"
        >
          <h2 className="titulo-secao text-lg text-marinho-900">E-mail</h2>
          <p className="mt-1 break-all text-areia-800">{MARCA.contato.email}</p>
          <p className="mt-2 text-sm text-areia-600">Resposta em até um dia útil.</p>
        </a>
      </div>
      <p className="text-sm text-areia-600">
        Os avisos de agendamento e pagamento saem deste mesmo WhatsApp. Você pode responder a eles para falar com a equipe.
      </p>

      <h2 className="mt-8 titulo-secao text-xl text-areia-900">Problemas durante um serviço</h2>
      <p>
        O serviço é contratado entre a cliente e a profissional, e é ela quem responde pela execução. Ainda
        assim, queremos saber: registre o ocorrido por {ATENDIMENTO.canal} no mesmo dia, de preferência com fotos. A
        plataforma registra, pode mediar a conversa e pode estornar o pagamento retido.
      </p>

      <h2 className="mt-8 titulo-secao text-xl text-areia-900">Seus dados (LGPD)</h2>
      <p>
        Pedidos de acesso, correção ou exclusão de dados pessoais são atendidos pelo e-mail{" "}
        <a href={`mailto:${MARCA.contato.email}`} className="text-marinho-700 underline">
          {MARCA.contato.email}
        </a>
        , com assunto “LGPD”. Respondemos em até 15 dias. O que fazemos com cada dado está na{" "}
        <a href="/privacidade" className="text-marinho-700 underline">
          política de privacidade
        </a>
        .
      </p>

      <h2 className="mt-8 titulo-secao text-xl text-areia-900">Onde atendemos</h2>
      <p>{MARCA.regiao}.</p>
    </article>
  );
}
