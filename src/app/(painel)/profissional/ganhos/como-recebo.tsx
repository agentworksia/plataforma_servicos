/**
 * O repasse sai por Pix na chave do cadastro, direto para o banco dela. Antes ia para uma
 * subconta Asaas, e tirar o dinheiro de lá exigia ativar a conta e aprovar cadastro no
 * Asaas — duas etapas fora da nossa plataforma que ninguém adivinha sozinha. Esta
 * referência ficou de pé mesmo depois de encurtar, porque a dúvida "quando eu recebo"
 * aparece na tela onde ela vê o dinheiro.
 */
export function ComoRecebo({ prazoDias, chavePix }: { prazoDias: number; chavePix?: string }) {
  const passos: { titulo: string; texto: string }[] = [
    {
      titulo: "Você conclui o serviço",
      texto: `Ao marcar o serviço como concluído, o valor aparece aqui como "a receber". A liberação acontece ${prazoDias} ${prazoDias === 1 ? "dia" : "dias"} depois, prazo que existe para resolver qualquer contestação da cliente.`,
    },
    {
      titulo: "A plataforma envia o Pix",
      texto: chavePix
        ? `O valor que a cliente pagou fica retido com a plataforma até aqui. Liberado o repasse, ele vai por Pix para a chave do seu cadastro (${chavePix}) — na conta do seu banco, sem você precisar entrar em outro site.`
        : "O valor que a cliente pagou fica retido com a plataforma até aqui. Liberado o repasse, ele vai por Pix para a chave do seu cadastro — na conta do seu banco, sem você precisar entrar em outro site.",
    },
    {
      titulo: "O dinheiro cai na sua conta",
      texto:
        "Pix costuma cair em minutos. Enquanto o banco processa, o repasse aparece como liberado nesta lista; quando o dinheiro chega, ele passa a pago.",
    },
  ];

  return (
    <section className="rounded-cartao border border-areia-200 p-5">
      <h2 className="titulo-secao text-lg text-marinho-900">Como o dinheiro chega até você</h2>
      <p className="mt-1 text-sm text-areia-600">
        O repasse vai direto para a sua conta no banco. Você não precisa de conta em nenhum serviço de
        pagamento para receber.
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
        O Pix vai para a chave que está no seu cadastro, e ela precisa ser sua. Trocou de banco ou de
        número? Avise a gente antes do próximo serviço, senão o repasse sai para a chave antiga.
      </p>
    </section>
  );
}
