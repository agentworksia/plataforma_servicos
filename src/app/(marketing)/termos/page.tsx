import type { Metadata } from "next";
import { MARCA, linkWhatsApp } from "@/lib/marca";

export const metadata: Metadata = { title: "Termos de uso" };

export default function TermosPage() {
  return (
    <article className="space-y-4 text-areia-700">
      <h1 className="titulo text-3xl text-marinho-900">Termos de uso</h1>
      <p className="text-sm text-areia-500">Última atualização: 18 de dezembro de 2026.</p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">1. O serviço</h2>
      <p>
        A plataforma intermedia a contratação de serviços domésticos entre clientes e profissionais
        autônomas em {MARCA.regiao}: limpeza residencial, passadoria, limpeza pós-obra, passeio com cães
        (dog walker) e limpeza corporativa. A plataforma faz o encontro entre as partes, processa o
        pagamento e repassa o valor à profissional após a conclusão do serviço, retendo uma taxa de
        serviço.
      </p>
      <p>
        As diárias de 4 horas são agendadas em dois turnos, das 8h às 12h ou das 13h às 17h; as de 6 e 8
        horas, dentro do horário comercial, entre 8h e 18h. A limpeza pós-obra não tem preço de tabela nem
        agendamento pelo site: é <strong>somente sob análise</strong>, e o valor é combinado pelo canal de
        atendimento antes de qualquer cobrança.
      </p>
      <p>
        O contrato de prestação de serviço é firmado <strong>entre a cliente e a profissional</strong>. A
        plataforma não é parte nesse contrato: ela aproxima as duas pontas, organiza a agenda e cuida do
        pagamento.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">2. Ausência de vínculo</h2>
      <p>
        As profissionais cadastradas são <strong>autônomas e independentes</strong>. Não há entre elas e a
        plataforma vínculo empregatício, societário, de representação, de parceria ou de subordinação de
        qualquer natureza, e nada nestes termos, no uso da plataforma ou na prática entre as partes cria
        esse vínculo.
      </p>
      <p>
        A profissional define sozinha as cidades em que atende, os dias e horários de sua agenda e quais
        ofertas aceita ou recusa, sem exclusividade com a plataforma e sem jornada, meta, quantidade mínima
        de serviços ou ordem de serviço impostas por ela. Recusar uma oferta não encerra a conta, não
        bloqueia o acesso e não gera multa — pode apenas influenciar a ordem em que as próximas ofertas são
        apresentadas. A profissional usa os próprios instrumentos de trabalho, arca com os próprios tributos
        e contribuições previdenciárias e pode prestar serviços a quem mais quiser, inclusive a concorrentes
        da plataforma.
      </p>
      <p>
        A plataforma <strong>não seleciona, não supervisiona, não treina, não fiscaliza e não responde pela
        execução</strong> do serviço, nem pela conduta de clientes ou profissionais. A conferência de
        documentos no cadastro é uma <strong>checagem de identidade</strong> — serve para saber quem está do
        outro lado, não é garantia de desempenho, idoneidade, antecedentes ou resultado, e não transfere à
        plataforma a responsabilidade pelo serviço prestado. Quando a plataforma se refere a profissionais
        “verificadas”, é a esta checagem de identidade que se refere, e a nada mais.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">3. Cadastro</h2>
      <p>
        Para contratar ou prestar serviços é necessário criar uma conta com dados verdadeiros, com e-mail
        e celular válidos — são os canais de contato da plataforma — e comprovante de residência. As
        profissionais passam por aprovação manual e envio de documento com foto antes de receberem ofertas,
        e informam uma chave Pix pessoal, que é o único destino do repasse.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">4. Pagamento, retenção e cancelamento</h2>
      <p>
        O valor do serviço é cobrado da cliente <strong>depois</strong> que uma profissional aceita o
        atendimento, e não no momento do agendamento, por Pix ou cartão de crédito, conforme a escolha
        dela. A cobrança tem prazo para ser paga; vencido o prazo
        sem pagamento, a cobrança é cancelada e o horário volta a ficar disponível.
      </p>
      <p>
        Confirmado o pagamento, <strong>o valor integral fica retido na conta da plataforma</strong> até a
        conclusão do serviço. A parte da profissional não é creditada a ela no momento do pagamento: o
        repasse é feito por Pix, na chave pessoal informada por ela no cadastro, depois que o serviço é
        concluído e observado o prazo de liberação informado no painel. Essa retenção existe para que haja
        caixa para estornar a cliente quando o serviço não acontece.
      </p>
      <p>
        Cancelamentos feitos pela cliente com pelo menos 24 horas de antecedência são reembolsados
        integralmente. Após esse prazo não há reembolso, porque a profissional já reservou o horário e
        recusou outras ofertas para ele. Se nenhuma profissional aceitar o serviço, ou se a profissional
        designada não puder atender e não houver substituta, o valor é devolvido integralmente. A
        devolução volta pelo mesmo meio do pagamento; no cartão, pode levar até 10 dias úteis para
        aparecer na fatura.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">5. Comissão e mensalidade</h2>
      <p>
        Da cliente, a plataforma não cobra nada além do valor do serviço: não há mensalidade, taxa de
        adesão ou taxa de agendamento.
      </p>
      <p>
        Da profissional, a plataforma cobra uma <strong>comissão sobre cada serviço concluído</strong> e uma{" "}
        <strong>mensalidade para manter o acesso às ofertas</strong>. Os dois valores são informados antes
        do cadastro, na página{" "}
        <a href="/seja-profissional" className="text-marinho-700 underline">
          Trabalhe conosco
        </a>
        , e qualquer alteração passa a valer apenas para serviços agendados depois da mudança — o valor do
        repasse de um serviço é fixado no momento do agendamento. O cadastro é gratuito, e a mensalidade só
        é devida a partir da aprovação. Sem mensalidade em dia a profissional deixa de receber ofertas, sem
        que isso encerre sua conta ou a impeça de voltar.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">6. Responsabilidades</h2>
      <p>
        A profissional é responsável pela execução do serviço contratado, respondendo por atrasos, pela
        qualidade do que entrega e por eventuais danos causados durante o atendimento. A cliente é
        responsável por fornecer acesso ao imóvel e informações corretas, por garantir um ambiente seguro
        para o trabalho e por manter guardados objetos de valor.
      </p>
      <p>
        Danos ou disputas devem ser comunicados à plataforma em até 48 horas, pelos canais de{" "}
        <a href="/contato" className="text-marinho-700 underline">
          contato
        </a>
        . A plataforma registra o ocorrido, pode mediar a conversa entre as partes e pode estornar o
        pagamento retido — sem que nada disso a torne responsável pelo serviço, por sua qualidade ou por
        prejuízos dele decorrentes.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">7. Encerramento da conta</h2>
      <p>
        Qualquer das partes pode encerrar a conta quando quiser, sem aviso prévio e sem multa. Serviços já
        agendados e pagos seguem até a conclusão ou são estornados. A plataforma pode suspender contas que
        descumpram estes termos, com aviso do motivo pelos canais de contato.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">8. Contato e foro</h2>
      <p>
        Dúvidas e reclamações: WhatsApp{" "}
        <a
          href={linkWhatsApp()}
          target="_blank"
          rel="noreferrer"
          className="text-marinho-700 underline"
        >
          {MARCA.contato.whatsappExibicao}
        </a>{" "}
        ou{" "}
        <a href={`mailto:${MARCA.contato.email}`} className="text-marinho-700 underline">
          {MARCA.contato.email}
        </a>
        . Estes termos são regidos pela lei brasileira. Fica eleito o foro da comarca de Curitiba (PR),
        ressalvado o direito da pessoa consumidora de demandar no foro de seu domicílio.
      </p>
    </article>
  );
}
