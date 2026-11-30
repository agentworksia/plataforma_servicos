/**
 * O dinheiro do repasse cai numa conta Asaas aberta no nome dela, e para tirar de lá ela
 * precisa ativar essa conta e aprovar o cadastro no Asaas — duas etapas que não acontecem
 * dentro da nossa plataforma e que ninguém adivinha sozinha. Daí esta referência ficar na
 * tela onde ela vê o dinheiro, e não num e-mail que se perde.
 */
export function ComoRecebo({ prazoDias, email }: { prazoDias: number; email?: string }) {
  const passos: { titulo: string; texto: string }[] = [
    {
      titulo: "Você conclui o serviço",
      texto: `Ao marcar o serviço como concluído, o valor aparece aqui como "a receber". A liberação acontece ${prazoDias} ${prazoDias === 1 ? "dia" : "dias"} depois da conclusão, prazo que existe para resolver qualquer contestação da cliente.`,
    },
    {
      titulo: "A plataforma transfere para a sua conta Asaas",
      texto:
        "O valor que a cliente pagou fica retido com a plataforma até aqui. Liberado o repasse, ele é transferido para a conta Asaas aberta no seu nome e no seu CPF quando o seu cadastro foi aprovado. Nesta lista o repasse passa a aparecer como pago.",
    },
    {
      titulo: "Ative a sua conta Asaas — uma vez só",
      texto: `O Asaas manda um e-mail de ativação${email ? ` para ${email}` : " para o e-mail do seu cadastro"}, e é nele que você cria a sua senha. Se não encontrar, use "esqueci minha senha" em asaas.com com esse mesmo e-mail — a conta já existe, não crie outra.`,
    },
    {
      titulo: "Confirme os seus dados no Asaas — uma vez só",
      texto:
        "Dentro do Asaas você envia documento com foto e uma selfie, como em qualquer abertura de conta. Enquanto essa conferência não termina, o dinheiro fica guardado lá, mas a transferência para o banco não sai.",
    },
    {
      titulo: "Transfira para a sua conta no banco",
      texto:
        "Com a conta ativa, você entra em asaas.com, vê o saldo e pede a transferência para uma conta bancária no seu nome. Por Pix costuma cair na hora; por TED, no mesmo dia ou no próximo dia útil. O Asaas desconta a tarifa de transferência dele — o valor está na tabela de tarifas da sua conta.",
    },
  ];

  return (
    <section className="rounded-cartao border border-areia-200 p-5">
      <h2 className="titulo-secao text-lg text-marinho-900">Como o dinheiro chega até você</h2>
      <p className="mt-1 text-sm text-areia-600">
        Depois que o valor entra na sua conta Asaas, ele é seu: a plataforma não autoriza nem segura nada
        dali para a frente.
      </p>

      <ol className="mt-4 space-y-4">
        {passos.map((p, i) => (
          <li key={p.titulo} className="flex gap-3">
            <span
              aria-hidden
              className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-marinho-700 text-xs font-semibold text-white"
            >
              {i + 1}
            </span>
            <div>
              <p className="font-medium text-areia-900">{p.titulo}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-areia-700">{p.texto}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="mt-5 rounded-botao bg-laranja-50 px-4 py-3 text-sm text-areia-800">
        A conta Asaas é sua, não da plataforma. Se o e-mail de ativação não chegar, fale com a gente antes
        de abrir uma conta nova — o seu dinheiro está na que já existe.
      </p>
    </section>
  );
}
