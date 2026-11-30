import type { Metadata } from "next";

export const metadata: Metadata = { title: "Como funciona" };

export default function ComoFuncionaPage() {
  return (
    <article className="prose prose-slate max-w-none">
      <h1 className="titulo text-3xl text-marinho-900">Como funciona</h1>

      <h2 className="mt-8 titulo-secao text-xl text-areia-900">Para quem contrata</h2>
      <p className="mt-2 text-areia-700">
        Você escolhe o tipo de serviço, informa o endereço (atendemos Curitiba, a Região Metropolitana e o
        litoral de Santa Catarina),
        define data, horário, duração (4, 6 ou 8 horas) e a recorrência. O preço aparece na hora, calculado
        por tabela. Você só paga depois que uma profissional aceita o seu serviço.
      </p>
      <p className="mt-2 text-areia-700">
        A plataforma procura automaticamente uma profissional verificada — você não precisa procurar nem
        negociar. Quando alguém aceita, chega o Pix ou o link de cartão, e o serviço fica confirmado
        assim que você paga. O valor fica retido na conta da plataforma: a parte da profissional só é
        transferida para ela depois que o serviço é concluído. É isso que garante o dinheiro em caixa para
        devolver — se o serviço não acontecer, ou se você cancelar com 24 horas de antecedência, o valor
        volta integralmente. Ao final, você avalia o serviço.
      </p>

      <h2 className="mt-8 titulo-secao text-xl text-areia-900">Para quem trabalha</h2>
      <p className="mt-2 text-areia-700">
        A diarista se cadastra, envia documento com foto, define as regiões que atende, os tipos de serviço
        e a disponibilidade na agenda. O cadastro passa por aprovação manual. Depois de aprovada, ela recebe
        ofertas de serviço e aceita ou recusa cada uma dentro de um prazo. O repasse de cada serviço cai na
        conta dela depois da conclusão, descontada a comissão da plataforma.
      </p>
      <p className="mt-2 text-areia-700">
        As diaristas são autônomas e não têm vínculo com a plataforma: o serviço é contratado entre a
        cliente e a profissional. A plataforma aproxima as duas, organiza a agenda e cuida do pagamento.
      </p>

      <p className="mt-8 text-sm text-areia-500">
        Página informativa — o conteúdo final será revisado com o cliente.
      </p>
    </article>
  );
}
