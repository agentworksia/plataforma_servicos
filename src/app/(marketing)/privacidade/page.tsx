import type { Metadata } from "next";
import { MARCA } from "@/lib/marca";

export const metadata: Metadata = { title: "Política de Privacidade" };

export default function PrivacidadePage() {
  return (
    <article className="space-y-4 text-areia-700">
      <h1 className="titulo text-3xl text-marinho-900">Política de Privacidade</h1>
      <p className="text-sm text-areia-500">Última atualização: 28 de dezembro de 2026.</p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">Dados que coletamos</h2>
      <p>
        <strong>De quem contrata:</strong> nome, e-mail, celular (WhatsApp), comprovante de residência e o
        endereço onde o serviço será prestado. Para emitir a cobrança, também o CPF ou CNPJ de quem paga.
      </p>
      <p>
        <strong>De quem presta o serviço:</strong> nome, e-mail, WhatsApp, CPF, data de nascimento, foto de
        perfil, documento de identidade com foto, endereço residencial, comprovante de residência e a chave
        Pix para o repasse.
      </p>
      <p>
        Das duas partes perguntamos também como conheceram a plataforma (Instagram, TikTok, indicação,
        Google ou outro). A resposta serve só para sabermos quais canais trazem pessoas até aqui.
      </p>
      <p>
        O documento com foto serve para confirmar que a pessoa é quem diz ser, antes de ela entrar na casa
        de alguém. O comprovante de residência, pedido de clientes e de profissionais, confirma que o
        endereço informado é real — é a segurança de quem abre a casa e de quem vai até ela. O endereço
        residencial da profissional serve para sabermos de onde ela atende e organizar a fila de
        ofertas por região. A chave Pix é o único destino do repasse: sem ela, não há como pagar o serviço
        concluído.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">Por que podemos usar esses dados</h2>
      <ul className="ml-5 list-disc space-y-1">
        <li>
          <strong>Execução do contrato</strong> (LGPD, art. 7º, V): criar e manter a conta, intermediar o
          agendamento, cobrar a cliente e repassar o valor à profissional.
        </li>
        <li>
          <strong>Obrigação legal e fiscal</strong> (art. 7º, II): guarda de registros de acesso e das
          informações necessárias à emissão e à comprovação das cobranças.
        </li>
        <li>
          <strong>Consentimento</strong> (art. 7º, I): envio e guarda do documento de identidade e do
          comprovante de residência da profissional, aceito de forma explícita no cadastro e revogável a
          qualquer momento.
        </li>
        <li>
          <strong>Legítimo interesse</strong> (art. 7º, IX): prevenção a fraude — incluída a conferência do
          comprovante de residência da cliente — e apuração de incidentes relatados por clientes ou
          profissionais.
        </li>
      </ul>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">Com quem compartilhamos</h2>
      <p>
        A plataforma <strong>não vende dados</strong> e não os usa para publicidade. Compartilhamos o
        mínimo necessário com fornecedores que operam a infraestrutura, todos atuando como operadores de
        dados: a instituição de pagamento (dados de identificação, para emitir cobranças e executar o
        repasse Pix), o provedor de hospedagem e banco de dados, o provedor de e-mail transacional e a Meta, que entrega
        os avisos e as mensagens do atendimento por WhatsApp.
      </p>
      <p>
        Por iniciativa nossa, o WhatsApp leva só avisos sobre os seus serviços, pagamentos e cadastro. Para não receber
        mais, responda PARAR a qualquer aviso; os e-mails continuam. A nota e a observação que você mandar
        depois de um serviço ficam na avaliação, que a profissional também vê.
      </p>
      <p>
        Se você escrever para o nosso WhatsApp, guardamos a conversa, o seu número e o nome do seu perfil para
        poder responder. Só a equipe da plataforma lê essas mensagens.
      </p>
      <p>
        Dados de cartão de crédito <strong>não passam pelos nossos servidores</strong>: o pagamento com
        cartão acontece em ambiente da própria instituição de pagamento.
      </p>
      <p>
        A cliente vê o nome e a foto de perfil da profissional designada. A profissional vê o endereço do
        serviço apenas depois de aceitar o atendimento — nas ofertas aparecem só bairro e cidade. Com o
        serviço pago, ela recebe o endereço completo também pelo WhatsApp.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">Documentos e acesso</h2>
      <p>
        Os documentos enviados pelas profissionais e o comprovante de residência das clientes ficam em
        armazenamento privado e são abertos apenas pela equipe da plataforma, por meio de links
        temporários. Não são compartilhados com clientes nem com profissionais.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">Por quanto tempo guardamos</h2>
      <p>
        Dados de conta, enquanto a conta existir. Encerrada a conta, apagamos o que não for necessário
        manter: registros financeiros de serviços pagos ficam cinco anos, por prazo prescricional e
        obrigação fiscal, e os documentos de identidade e comprovantes de residência são apagados em até 30
        dias do encerramento. As conversas do atendimento pelo WhatsApp são apagadas depois de 12 meses.
        O registro dos avisos enviados (para qual e-mail ou número, e se chegou) é apagado depois de 6 meses.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">Cookies</h2>
      <p>
        Usamos apenas cookies necessários ao funcionamento: o que mantém você conectada após o login. Não
        usamos cookies de publicidade nem de rastreamento de terceiros.
      </p>

      <h2 className="mt-6 titulo-secao text-xl text-areia-900">Seus direitos</h2>
      <p>
        Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados, revogar o consentimento
        do envio de documentos e saber com quem foram compartilhados. Escreva para{" "}
        <a href={`mailto:${MARCA.contato.email}`} className="text-marinho-700 underline">
          {MARCA.contato.email}
        </a>{" "}
        com o assunto “LGPD”. Respondemos em até 15 dias, ressalvadas as informações que a lei nos obriga a
        manter. Os canais completos estão na página de{" "}
        <a href="/contato" className="text-marinho-700 underline">
          contato
        </a>
        .
      </p>
    </article>
  );
}
