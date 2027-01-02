<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Prime Diárias — plataforma de serviços de limpeza

Marketplace de dois lados: **cliente** agenda limpeza, **profissional** (diarista) executa.
A plataforma faz o matching, retém o pagamento e repassa após a conclusão. Escopo completo
do produto em [`PROMPT-INICIAL.md`](PROMPT-INICIAL.md).

Praças: Curitiba + Região Metropolitana (PR) e o litoral de Santa Catarina, de Itapoá a
Florianópolis. O nome comercial fica só em `src/lib/marca.ts`; o logo em `public/marca/`.

## Stack

- **Next.js 16** (App Router, Turbopack) + TypeScript + Tailwind v4
- **Prisma 7** + PostgreSQL (Supabase). Prisma 7 exige driver adapter (`@prisma/adapter-pg`);
  client gerado em `src/generated/prisma` (git-ignored, recriado por `postinstall`).
  Config do CLI em `prisma7.config.ts` (lê `.env` via `dotenv`).
- **Auth.js v5** (`next-auth@beta`), estratégia JWT, provider Credentials + `@auth/prisma-adapter`.
  Papéis `CLIENTE` / `PROFISSIONAL` / `ADMIN` na sessão.
- **Supabase Storage** para foto de perfil e documentos (bucket privado, LGPD).
- **Resend** para e-mail transacional.
- **Pagamento**: interface `PaymentProvider` (`src/lib/payments/`), com `fake` e `asaas`.
  Trocar de provedor = implementar a interface + `PAYMENT_PROVIDER`. Segurança, variáveis e
  pendências em [`SEGURANCA-PAGAMENTOS.md`](SEGURANCA-PAGAMENTOS.md).
- Deploy na **Vercel**.

## Estrutura

```
prisma/
  schema.prisma          modelo de dados completo (23 models, multi-cidade)
  seed.ts                configs, regiões, tabela de preços, usuários demo
src/
  app/
    (marketing)/         landing e páginas informativas
    (auth)/              login, cadastro (ver "Cadastro: dois caminhos")
    (painel)/            área logada; layout faz requireUser, sub-layouts requireRole
      cliente/ profissional/ admin/
    agendar/             CTA público do fluxo de agendamento
    api/auth/[...nextauth]/   handlers do Auth.js
    api/webhooks/pagamento/   webhook do provedor de pagamento
  components/ui/          button, input, label, card, badge, empty-state (estilo shadcn, manual)
  components/             marca (logo + araucária), site-header, site-footer, seletor-preco
  lib/
    env.ts               validação das env vars (zod) — server only
    db.ts                PrismaClient singleton + PrismaPg adapter
    marca.ts             nome comercial da plataforma (fonte única)
    auth/                config, dal (getSession/requireUser/requireRole), actions
    pricing/index.ts     preço = f(tipo, duração, região) + extras − taxa (lê PricingRule)
    pricing/tabela.ts    tabela inicial (só para região nova) + regras de duração e fim de semana
    pricing/vitrine.ts   preços em vigor, do banco, para a capa e o /agendar
    ranking/             pontuação interna das profissionais (só o admin vê)
    matching/            fila de elegibilidade + atribuição
    payments/            interface + provider fake
    storage/ email/      wrappers Supabase Storage / Resend
    regioes.ts           cidades da RMC + checagem grosseira de CEP
    validation/          schemas zod compartilhados
public/fotos/            fotos dos serviços (Unsplash, licença livre)
```

## Convenções

- **Dinheiro é sempre `Int` em centavos** (BRL). Formatação em `src/lib/format.ts`.
- **Duas espécies de data, e trocá-las desloca o dia.** O banco é UTC.
  *Date-only* (`Booking.data`, `dataNascimento`, `ASSINATURA_COBRANCA_INICIO`) é gravada ao
  meio-dia UTC por `dataDeInput` e formatada em **UTC** (`formatData`), senão o dia salta.
  *Instante* (`criadoEm`, `pagoEm`, `ativaAte`, `pagamentoExpiraEm`, `concluidoEm`,
  `liberadoEm`) é momento no tempo e se formata **no fuso de Brasília** —
  `formatInstante` / `formatDiaLocal` / `formatDiaLocalCurto`. Um cadastro das 21 h de terça
  formatado em UTC aparece como quarta-feira. E nunca use `getHours()` num instante: na
  Vercel o servidor é UTC, então a hora sai 3 h adiantada.
  Comparar date-only com "hoje" tem a mesma armadilha: `new Date()` com `setUTCHours(0)`
  depois das 21 h de Brasília já é o dia seguinte, e o serviço de hoje cai fora de
  `data >= hoje` — some da tela justamente quando a profissional terminou de trabalhar.
  Use `hojeEmBrasilia()`; para hora do dia, `minutosAgoraEmBrasilia()`.
- Horários na agenda **e duração do serviço**: `Int` = minutos. Duração em minutos porque o
  dog walker vende meia hora — `formatDuracao()` traduz para "30 min" / "4 h" na tela.
- **O preço em vigor é o do banco (`PricingRule`), editado em `/admin/precos`.** Capa, `/agendar` e
  cobrança leem dele: telas por `lib/pricing/vitrine.ts`, cobrança por `calcularPreco`, com a mesma
  regra de área (`areaDoEndereco`) e o mesmo arredondamento. `TABELA_BASE` (`lib/pricing/tabela.ts`)
  é só o valor inicial de uma região nova — nunca a mostre para a cliente. Até 22/12/2026 as telas
  a usavam: o painel subiu a diária de 6 h de Curitiba para R$ 240, o site seguiu mostrando R$ 220
  e duas clientes foram cobradas acima do que viram. A capa agrupa sozinha as cidades de tabela
  igual; cidade com preço próprio ganha aba. Seed e `db:precos` só criam regra que falta, não
  sobrescrevem preço do painel nem reativam região.
- **Repasse é por regra de preço** (`PricingRule.repassePct`), editável em `/admin/precos`:
  praça e tipo de serviço têm margens diferentes. `null` segue `Setting.TAXA_PLATAFORMA_PCT`,
  então a tabela inteira nasce no padrão e o admin só preenche a exceção. O percentual é o da
  **profissional**, não o da plataforma — a tela mostra o complemento ao lado enquanto se digita,
  justamente para ninguém digitar 15 pensando em comissão. `calcularPreco` arredonda o repasse e
  dá o resto à taxa, porque é o repasse que vai no split do Asaas; `taxa + repasse == total`
  sempre. Mudar o percentual não mexe em serviço já agendado: `Booking` guarda os dois valores
  em centavos no momento do agendamento, e a cobrança lê de lá.
- **Cidade se compara sem acento**, por `chaveCidade` (`lib/regioes.ts`). O `mode: "insensitive"`
  do Postgres casa "CURITIBA" com "Curitiba", mas não "Araucaria" com "Araucária" — e endereço
  antigo foi digitado à mão. Quem resolve a área é `areasAtivasDaCidade`/`resolverServiceArea`
  (`lib/areas.ts`), e a fila de ofertas filtra pelos **ids** que ela devolve, não pelo nome: com
  o nome na query, um serviço válido nascia e a fila saía vazia. Por isso a cidade do endereço
  novo em `/agendar` é uma **lista**, não campo livre.
- Validação de entrada **sempre no backend** (server action / route handler), mesmo com validação no client.
- Sem escopo extra sem alinhar: telas de feature ainda não construídas mostram estado vazio explicando o que falta.

### Design

Tokens em `src/app/globals.css`, não nas cores padrão do Tailwind:

A paleta sai do logo — qualquer cor nova precisa sair dele também, não de escolha avulsa:

- `marinho-*` — azuis do logo. `marinho-700` (#14355c) é o navy da marca e o botão primário;
  `marinho-400` (#5580a8) é o azul de apoio.
- `areia-*` — neutros quentes; `areia-50` é o fundo da página, `areia-900` o texto.
- `laranja-*` — único acento: selo, destaque, aviso. Não há verde na paleta.
- Raio por função: `rounded-botao` / `rounded-cartao` / `rounded-foto` — não um valor único para tudo.
- Títulos usam `.titulo` / `.titulo-secao`, que acionam o eixo de largura da Archivo variável.
- Sombra só no elemento elevado (cartão de preço); o resto estrutura com borda.
- Animação: a entrada da capa (`.entra` / `.entra-foto`) e as barras de `/admin/dashboards`
  (`.cresce-lado` / `.cresce-alto`), sempre dentro de `prefers-reduced-motion`.

## Comandos

| Comando | O quê |
|---|---|
| `npm run dev` | dev server |
| `npm run build` | `prisma generate` + `next build` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:migrate` | cria/aplica migration (dev) |
| `npm run db:deploy` | aplica migrations (produção) |
| `npm run db:seed` | reaplica configs, regiões e a tabela de preços. Cria cliente e 3 diaristas demo com histórico **só** se `SEED_DEMO_PASSWORD` estiver definida e `DATABASE_URL` for local (essa é a senha deles); nunca cria ADMIN |
| `npm run db:studio` | Prisma Studio |

## Estado atual

Fluxo do cliente fecha ponta a ponta: agendar → pagar (provider fake) → matching → conclusão →
avaliação → repasse. Identidade visual aplicada em todas as telas.

Recuperação de senha é **só por e-mail** (Resend). A tela já mostra a opção de SMS desativada —
falta contratar provedor; quando houver, é ligar o canal em `lib/auth/recuperacao.ts`. O token vai
em claro no link e só o hash SHA-256 fica no banco, reaproveitando `VerificationToken`.

**E-mail funciona em produção** — conferido em 10/12/2026 no painel do Resend: `POST /emails`
devolve 200 e a aba Emails mostra "Delivered" para destinatários reais (aprovação de cadastro,
designação de diária, serviço concluído, aviso aos admins). A `RESEND_API_KEY` da Vercel é a
chave real `prime-diarias-producao`, e o domínio `primediarias.com.br` está verificado (DKIM,
SPF em `send.` e DMARC publicados no DNS). O remetente é `nao-responda@primediarias.com.br`.
Duas ressalvas que continuam valendo:

- **O comentário da variável na Vercel ainda diz `re_placeholder`, e é mentira** — sobrou da
  criação e nunca foi apagado. Foi por ele que este arquivo afirmou por semanas que nenhum
  e-mail chegava. Não diagnostique envio por comentário de variável: olhe o painel do Resend.
- **A chave do `.env` local devolve 401**, então em `npm run dev` nada sai. É problema só da
  máquina, não de produção.

**A cliente recebe dois e-mails** (`avisarCobrancaACliente`, desde 22/12/2026): quando a cobrança
nasce e 3 h antes de vencer o prazo de 12 h. Antes nada ia para ela, e em 06/12/2026 uma cliente
ficou com o prazo correndo sem saber. Todo envio é `try/catch` que só loga, então falha nova é
silenciosa. Os avisos ficam em `lib/email/notificacoes.ts`.

Regras de negócio que não são óbvias pelo código:

- **A cobrança nasce no aceite, não no agendamento.** Até alguém aceitar não se sabe se há
  profissional para o horário, e cobrar antes deixaria a cliente paga esperando. Fluxo: agendar →
  fila → aceite → cobrança (`lib/bookings/cobranca.ts`) → webhook confirma → `AGENDADO`. Entre
  o aceite e o pagamento o serviço fica em `AGUARDANDO_PAGAMENTO`, com prazo de 12 h; vencido,
  a rota de cron devolve o horário à fila.
- **Retenção, não split** (mudou em 30/11/2026 — antes era o contrário). A cobrança do serviço
  **não leva split**: o valor inteiro entra na conta da plataforma quando a cliente paga, e a
  parte da profissional sai por **transferência** (`POST /transfers`) quando o admin libera o
  repasse, depois da conclusão. O motivo é ter caixa para
  estornar: com split, o Asaas credita a profissional no ato do pagamento e não há campo para
  segurar, então um serviço não realizado deixava a plataforma devendo o estorno.
  Consequências que mordem se forem esquecidas:
  - **"Liberar repasse" agora move dinheiro de verdade.** Não é mais conciliação.
  - **O repasse sai por Pix na chave pessoal dela, e esse é o único destino** (desde
    30/11/2026; a carteira Asaas como reserva caiu em 03/12/2026). `pixAddressKey` +
    `pixAddressKeyType`, e os nomes dos tipos não batem com os nossos: `TELEFONE`→`PHONE`,
    `ALEATORIA`→`EVP` (`chavePixAsaas` traduz). `liberarRepasse` recebe `chavePix` e
    `tipoChavePix` **obrigatórios** — não existe mais caminho para `walletId`. O motivo é a
    profissional: dinheiro na subconta Asaas só sai de lá depois que ela ativa a conta pelo
    e-mail do Asaas **e** aprova cadastro com documento e selfie — duas etapas fora da
    plataforma, que ninguém adivinha. Na chave Pix cai no banco dela sem etapa nenhuma, e ela
    nunca precisa saber que o Asaas existe. O cadastro exige a chave (`validation/profissional.ts`),
    então ela sempre tem; `payouts-actions` ainda confere antes de transferir.
  - **Transferência Pix pode voltar "em processamento".** Então o repasse só vira `PAGO` com
    status `DONE`; antes disso fica `LIBERADO`, e o cron de cobranças confere depois
    (`confirmarRepassesEmTransito`). `FAILED`/`CANCELLED` devolvem o repasse a `PENDENTE` —
    o dinheiro não saiu, logo ainda é devido. **Validado em produção em 03/12/2026**: o
    repasse de R$ 187,00 para a Bruna (transferência `01ad1587-e120-43c6-9905-43d9a85546dd`)
    saiu do painel, o Asaas devolveu `PENDING`, o nome do titular bateu com o da profissional
    e o valor caiu na conta dela no mesmo dia. **Taxa R$ 0,00** — o Pix de repasse não come
    comissão. Foi a primeira transferência real da plataforma.
  - `exigeDestinoDeRepasse()` (era `exigeCarteira`) vale para todo provider `asaas`: a fila
    exige **chave Pix**, e só ela.
  - `ASAAS_SPLIT` **foi removida**, e com ela o campo `split` de `CriarCobrancaInput`: era
    aceito e ignorado, o que é pior que não existir. Isto é regra de negócio, não configuração.
  - Cobranças criadas antes dessa data já têm split gravado no Asaas e vão creditar
    automaticamente — o modelo novo só vale para cobranças novas. Liberar o repasse de uma
    delas transferiria o valor **de novo**, então `payouts-actions` barra toda cobrança
    anterior a `INICIO_DA_RETENCAO` e manda dar baixa na mão. Era um clique de distância:
    a diária da Silmara (R$ 136,00 para a Bruna) já estava na fila de repasse com o split
    pago. O extrato do Asaas prova: na fatura 982832716 (R$ 160,00, 30/11) há a linha
    "Comissão transferida para o parceiro BRUNA — R$ 136,00". Na fatura seguinte,
    983788717 (R$ 220,00, mesma data, primeira cobrança sem split), essa linha **não
    existe** — o valor inteiro ficou na conta da plataforma, que é o modelo atual.
- **A rotina roda a cada 5 minutos pelo Supabase** (`pg_cron` + `pg_net`, em
  `prisma/cron-supabase.sql`), chamando `/api/cron/cobrancas`; o cron da Vercel é diário e ficou de
  reserva. Ela passa ofertas vencidas à próxima (`passarOfertasVencidas`), lembra a cliente do
  prazo, libera aceites não pagos, cobra séries e refaz estornos. `comTrava` impede duas execuções
  juntas. O token do agendador está só no cofre do Supabase; em `settings` fica o SHA-256.
- **Só é `REEMBOLSADO` o que o Asaas devolveu** (`lib/bookings/estorno.ts`). Recusa vira
  `REEMBOLSO_RECUSADO`, com motivo em `/admin/aguardando`, e o cron tenta de novo de hora em hora; Pix
  em trânsito é `REEMBOLSO_PROCESSANDO`. A causa que o Asaas documenta é **falta de saldo na conta**.
- **Cartão: o Asaas confirma duas vezes** — na aprovação (`CONFIRMED`) e cerca de 32 dias depois
  (`RECEIVED`), quando o dinheiro entra. O repasse sai antes disso, com o saldo da plataforma. Por
  isso `confirmarPagamentoDeServico` só sai de `PENDENTE`/`FALHOU`. A cobrança segue
  `Booking.metodoPagamento`; o cartão é digitado na fatura do Asaas, nunca aqui.
- **A cliente cancela sozinha até 12 h antes** (`HORAS_MINIMAS_PARA_CANCELAR`), inclusive aguardando
  pagamento: aí a cobrança é removida no Asaas antes. O reembolso integral segue nas 24 h dos termos.
- **Pix e cartão podem ser trocados na hora de pagar** (`trocarMetodo`, `PUT /payments/{id}`), na diária e
  na mensalidade, mantendo a mesma cobrança. A cobrança automática mensal no cartão **não é garantida**: a
  documentação só a descreve quando o cartão é enviado pela API, e aqui ele é digitado na fatura.
- **Estorno e remoção de cobrança são coisas diferentes, e o provedor não aceita a troca.**
  `reembolsar` (`POST /payments/{id}/refund`) só vale para cobrança **recebida**;
  `cancelarCobranca` (`DELETE /payments/{id}`) só vale para **pendente ou vencida**, e não
  devolve dinheiro — só impede que o link continue pagável. O cron de prazo vencido usa a
  segunda. Usava a primeira, o Asaas recusava, o `catch` engolia e o link seguia vivo no
  Asaas depois de o nosso `Payment` ter sido apagado: quem pagasse por ele mandava dinheiro
  para uma cobrança órfã, o webhook só logava "cobrança desconhecida" e a cliente ficava
  paga com o serviço ainda em `AGUARDANDO_PAGAMENTO`. Aconteceu com a Mirna em 06/12/2026.

- **Termos e privacidade são parte do produto, e envelhecem com ele.** Em 10/12/2026 os
  dois descreviam um negócio morto: os termos diziam que a parte da profissional era
  "creditada a ela" no pagamento (modelo de split, encerrado em 30/11) e a privacidade
  justificava coletar renda e endereço para "abrir a conta em nome da profissional"
  (subconta, encerrada em 03/12). Uma cliente pesquisou a plataforma numa IA e voltou
  desconfiada — rótulos de "rascunho"/"provisório" em tela, sem contato e sem empresa
  identificada. **Ao mudar o fluxo de dinheiro ou o que o cadastro pede, abra
  `(marketing)/termos` e `(marketing)/privacidade` na mesma tarefa.** Canais públicos
  ficam em `MARCA.contato` (`lib/marca.ts`), fonte única de rodapé, `/contato`, avisos do
  painel e documentos.
- **A renda mensal saiu do cadastro da profissional** (10/12/2026). Existia só para o
  Asaas abrir subconta; sem essa finalidade, era coleta indevida (LGPD, art. 6º) e o
  campo mais assustador do formulário para quem avalia se a plataforma é golpe. A coluna
  `rendaMensal` segue no schema marcada como morta — ninguém a lê. O endereço residencial
  **fica**: organiza a fila por região. A chave Pix **continua obrigatória**: é o único
  destino do repasse.

- **A chave do Asaas começa com `$`, e isso quebra arquivos `.env`.** O carregador do Next
  expande `$algo` como referência a outra variável, então a chave chega vazia e o erro é
  "PAYMENT_PROVIDER=asaas exige ASAAS_API_KEY" com o arquivo preenchido. Escapar com `\$` e
  aspas simples também não resolveram. Para rodar local contra o Asaas, exporte no shell:
  `PAYMENT_PROVIDER=asaas ASAAS_API_KEY='$aact_...' npm run dev`. Na Vercel não acontece,
  porque lá as variáveis vêm do painel.
- **Quem marca o serviço como feito é a profissional**, e o botão "Concluí este serviço"
  aparece na lista dela (`/profissional`) depois da hora de término combinada — antes disso
  ela ainda está no serviço. Concluir não exige "iniciar". Serviço com data vencida e sem
  conclusão ganha uma seção própria, "Aguardando a sua confirmação": ele saía da lista de
  próximos e nenhuma tela o alcançava mais, então ela trabalhava sem ter onde avisar.
- **Nada vai ao local antes de a cliente pagar.** `AGENDADO` significa pago: só a cobrança
  confirmada põe o serviço nesse estado, e `iniciarServico`/`concluirServico` exigem pagamento
  e que o dia do serviço tenha chegado. A atribuição manual do admin gera a cobrança como o
  aceite e se desfaz se o provedor recusar; numa série, as ocorrências futuras ficam
  reservadas em `AGUARDANDO_PAGAMENTO` e são cobradas pelo cron 48 h antes da data.
  Liberar repasse confere se existe pagamento — antes dava para pagar serviço não cobrado.
- **Cadastro: dois caminhos.** `/cadastro` é uma **tela de escolha**, não um formulário —
  `/cadastro/cliente` e `/cadastro/profissional` é que têm os formulários. Antes `/cadastro`
  era o formulário de cliente e o caminho da diarista era um link de rodapé: alguém preencheu
  a conta errada. Não volte a apontar "Criar conta" direto para um dos dois. Os dois
  formulários abrem com `CabecalhoCadastro` (selo do papel + link para trocar), e o preço
  da mensalidade aparece antes do primeiro campo no da profissional.
- **O que o cadastro exige, dos dois lados** (desde 18/12/2026): **celular** (11 dígitos com o
  9, `celularSchema` — fixo não recebe WhatsApp, e é o canal da equipe), e-mail, **comprovante
  de residência** e **"Como nos conheceu?"** (`User.comoConheceu`, enum `ComoConheceu`). Tudo
  validado na server action. O comprovante da profissional é um `ProfessionalDocument`
  `COMPROVANTE_ENDERECO`; o da cliente fica em `ClientProfile.comprovanteResidencia*`, no bucket
  de documentos (`clientes/<uuid>/`). Contas anteriores têm esses campos `null` — nada exige
  de quem já tinha conta. O admin vê os dados de contato em `/admin/clientes`; o comprovante
  abre por `/admin/clientes/[id]/comprovante`, que confere ADMIN e assina a URL **no clique**
  (não ao montar a lista). Três arquivos no cadastro da profissional estouravam o teto padrão
  de 1 MB da server action: `next.config.ts` sobe para 4 MB (a Vercel aceita 4,5 MB), e
  `MAX_ARQUIVO_BYTES` acompanha. Ao mudar o que o cadastro pede, termos e privacidade mudam junto.
- **Mensalidade da profissional** (`lib/assinaturas/planos.ts`, fonte única dos valores):
  R$ 17,99/mês, ou R$ 14,99 × 12 no anual. O anual é **uma compra parcelada** (`criarParcelamento`),
  não assinatura: a primeira parcela confirmada libera os 12 meses de uma vez. Também pode ser pago
  **à vista** (R$ 179,88, `parcelas: 1`): aí o `providerId` da assinatura é o da própria cobrança (`pay_…`),
  e o webhook a reconhece por ele, porque o evento vem sem `subscription` nem `installment`. Ele **só aceita cartão** — parcelar é coisa de
  cartão; no Pix as 12 vezes seriam 12 cobranças avulsas. `Plano.metodos` manda, e a server
  action valida contra ele, não só a tela. Sem plano em dia a profissional não entra na fila, a
  partir da data em `Setting.ASSINATURA_COBRANCA_INICIO` — **em vigor desde 25/11/2026**; o
  seed nasce em 2099 e só reescreve a descrição, então mudar o valor no banco é permanente.
  O preço aparece em `/seja-profissional` e no topo do cadastro: ela manda documento e foto
  para entrar, e descobrir a mensalidade só depois da aprovação seria pegadinha.
  A comissão da plataforma é 15% (`Setting.TAXA_PLATAFORMA_PCT`), igual para todas.
- **Quem dá acesso é `Assinatura.ativaAte`, não `Assinatura.status`.** `estaEmDia` e a fila de
  ofertas olham só o período pago; o status é descritivo e **segue** o período. Motivo: o Asaas
  emite a cobrança do ciclo seguinte antes do vencimento e manda `PAYMENT_OVERDUE` dela assim
  que vence, com o mês corrente pago — `registrarMensalidadeAtrasada` gravava `ATRASADA` na
  hora, e as duas profissionais saíram da fila com acesso pago até 26/12 e 28/12, vendo
  "Sem acesso" na própria tela. Agora `ATRASADA` só entra quando `ativaAte` passa, e é
  `sincronizarStatusDasAssinaturas` (no cron) que faz a virada — nos dois sentidos, porque
  `ATRASADA` com mês pago é status mentindo. `CANCELADA` e `PENDENTE` a varredura não toca:
  cancelar de propósito não zera `ativaAte`, quem pagou o mês usa até o fim.
- **A fatura de cada mês é buscada no Asaas** (`renovarFaturas`, no cron, desde 22/12/2026), nos 7
  dias finais do acesso. As notificações do Asaas estão desligadas e `checkoutUrl`/`pixCopiaCola`
  guardavam para sempre a fatura do primeiro mês. Hoje esses campos só têm fatura em aberto: pagar
  ou cancelar os zera. Ela recebe e-mail quando a fatura aparece, na véspera e no fim do acesso.
- **WhatsApp automático** (`lib/whatsapp`, direto na Cloud API da Meta, número (41) 99136-0162). Quinze
  modelos em `modelos.ts`; `preparar`, no cron, registra o número e cadastra os que faltam de hora
  em hora até a Meta aprovar. **Texto aprovado não se edita no código**: use nome novo. O e-mail
  continua saindo junto. `Setting.WHATSAPP_ENVIO` manda: `desligado` (padrão, nenhuma chamada à
  Meta, nem as da rotina), `ligado` ou um celular, e aí só ele recebe. PARAR/VOLTAR mexem em `User.whatsappRecusadoEm`.
- **Desligado desde 01/01/2027:** a Meta restringiu a empresa em 28/12/2026 por "automação" e negou a análise. Não religue sem
  confirmar que a restrição caiu. Receber mensagem continua funcionando; responder é pelo aparelho da equipe.
- **Aviso manual** (`lib/whatsapp/manual.ts`): os botões "Enviar pelo WhatsApp" do painel abrem `wa.me` com o texto pronto, sem API.
  O clique vira `AvisoEnviado` com `motivo: "aberto por …"`; se foi enviado, só a pessoa sabe. Quem pediu PARAR não aparece.
- **O mesmo número atende o público** em `/admin/atendimento` (desde 28/12/2026). O que não é botão, PARAR/VOLTAR
  nem observação de nota vira `ConversaWhatsapp`/`MensagemWhatsapp` (`lib/whatsapp/atendimento.ts`). Texto livre só
  até 24 h depois da última mensagem da pessoa, e cada resposta pode ser cobrada. Só texto: mídia recebe pedido para escrever.
  As mensagens são apagadas com 12 meses, prazo prometido na política de privacidade. Tabela nova precisa de
  `ENABLE ROW LEVEL SECURITY` na migration, senão a API do Supabase a expõe.
- **`conferirLiberacao`** (no cron, de hora em hora) pergunta à Meta se a conta pode enviar e registra o
  motivo no log. O botão "Reenviar avisos" de `/admin/agendamentos` repete cobrança e designação de
  serviço em `AGUARDANDO_PAGAMENTO`, no máximo uma vez a cada 10 minutos.
- **Botões do WhatsApp agem na plataforma** (`lib/whatsapp/respostas.ts`): aceitar/recusar oferta e nota de
  1 a 5. A regra é a mesma do painel (`professionals/ofertas.ts`, `bookings/avaliacao.ts`). Depois da nota, a
  próxima mensagem em 24 h vira a observação. Não há grupo: a Meta só permite grupo criado pela API, com
  conta oficial verificada e até 8 pessoas, e não aceita grupo que já existe.
- **Todo aviso fica em `AvisoEnviado`** por 6 meses (`lib/avisos/registro.ts`), prazo prometido na política de privacidade:
  e-mail e WhatsApp, ligado ao serviço. O webhook da Meta completa com entregue, lido ou recusado; e-mail só diz
  "enviado", porque não há webhook do Resend. Falhas aparecem em `/admin/avisos`. Nada é reenviado sozinho.
- **O admin edita, cancela e exclui** em `/admin/agendamentos` e `/admin/aguardando` (`lib/admin/gestao-actions.ts`).
  Excluir só vale sem pagamento; com dinheiro, cancela-se. Mudar o horário reabre o prazo de recusa da profissional.
  Existindo cobrança, o valor não muda.
- **Prazo de pagamento vencido com a data já passada cancela o serviço** (`canceladoPor: "SISTEMA"`); antes da data, volta à fila.
- **A Meta cobra por aviso entregue**, inclusive dentro da janela de 24 h desde 01/10/2026. Texto livre tem
  1.000 por mês grátis.
- **Os administradores não têm telefone no cadastro**: os celulares deles ficam em `Setting.WHATSAPP_ADMINS`,
  separados por vírgula.
- **Serviço que sai da agenda avisa a profissional** (`avisarServicoRetirado`, WhatsApp e e-mail): cliente
  cancelou, não pagou no prazo, série encerrada ou admin trocou a profissional.
- **Endereço completo só sai em `prof_servico_confirmado`** (e-mail, WhatsApp e botão manual), com o serviço aceito e pago. Oferta e
  designação mostram bairro e cidade. O admin vê o endereço em `/admin/agendamentos`.
- **O contato com pessoas sai de `ATENDIMENTO`** (`lib/marca.ts`). `WHATSAPP_ATENDIMENTO = null` volta
  todas as telas para o e-mail.
- **A plataforma não abre subconta Asaas** (desde 03/12/2026). O Asaas cobra **R$ 12,90 por
  conta criada** — confirmado no extrato, duas cobranças em 28 e 29/11/2026 — e, desde que o
  repasse sai por Pix na chave pessoal dela, a subconta não tinha uso nenhum no fluxo de
  dinheiro: era taxa paga por nada. `criarSubconta` saiu da interface
  `PaymentProvider` e dos dois providers, e a aprovação do cadastro não chama mais nada disso.
  Isto é regra de negócio, não configuração: não volte a criar subconta sem antes mudar o
  destino do repasse. As colunas `asaasAccountId`/`asaasWalletId` ficam no schema porque três
  profissionais já têm conta aberta de antes; nada as lê no fluxo.

- **Designar exige plano em dia, e a lista sugere quem tem menos diárias.** `atribuirManualmente`
  recusa profissional sem `ativaAte` vigente (a mesma regra da fila automática); a tela já
  desabilita a opção, o servidor confere de novo. `preparaOpcoesDeDesignacao`
  (`lib/admin/designacao.ts`) ordena, por serviço, quem tem plano em dia **e** atende o tipo e a
  cidade, da que tem menos diárias pela frente para a que tem mais; a primeira leva a estrela.
  É sugestão: nada vem pré-selecionado, e a fila automática continua pela pontuação.
- **Serviço designado pelo admin: ela confirma ou recusa em 3 h.** Não há vínculo de trabalho —
  a profissional não é obrigada a aceitar diária que não escolheu. `atribuirManualmente` grava
  `designadoEm` e `recusaAte` (`prazoDeRecusa`, em `lib/bookings/designacao.ts`: 3 h, nunca
  depois da hora de início do serviço) e manda `avisarDesignacao`. No painel dela isso vira a
  seção do topo, com "Recebi, vou atender" (`confirmarRecebimento`) e "Não vou poder atender"
  (`recusarDesignacao`); o botão de recusar desaparece com o prazo, o de confirmar fica.
  Confirmar não mexe em status nem em dinheiro: serve para o admin saber que a diária foi vista,
  em vez de descobrir no dia que ninguém apareceu.
  - **A recusa não toca no pagamento.** O dinheiro segue retido, o serviço volta a
    `AGUARDANDO_PROFISSIONAL` com `urgente = true` e a fila recomeça. Quem estorna, se ninguém
    aceitar, é o admin — avisado por e-mail na hora.
  - `urgente` põe a oferta no topo do painel da próxima e marca o e-mail como urgente. É isso
    que "prioridade" significa aqui: não existe fila global de serviços, a fila é por serviço.
  - A recusa grava `BookingOffer` `RECUSADA` para ela não ser chamada de novo para o mesmo
    serviço — a fila ignora quem já respondeu. E **não** entra na pontuação: o ranking conta
    recusa de *oferta*, que é o que ela escolheu não pegar.
  - Por isso `criarCobrancaDoAceite` precisa aceitar serviço **já pago**: quando a próxima
    aceita, não há cobrança nova, mas o status tem de voltar a `AGENDADO`, senão o serviço fica
    preso em `AGUARDANDO_PROFISSIONAL` e ela não consegue concluir.
  - `prazoDeRecusa` fica fora de `designacao-actions.ts` porque arquivo `"use server"` só
    exporta função async — constante ali quebra o build.
- **A oferta avisa.** `atribuirProximaDaFila` e `atribuirSerie` mandam `avisarOfertaNova`
  (pergunta "quer pegar?", com o repasse e o prazo). Antes a oferta nascia só no banco e
  aparecia no painel: quem não estava com o site aberto perdia o prazo sem saber que tinha sido
  chamada. Nenhum e-mail leva o endereço completo, só bairro e cidade, igual ao painel.
- **Os admins são avisados em cada etapa** por `avisarAdminsDoBooking`: agendamento criado,
  recebimento confirmado, recusa, conclusão e cancelamento. Um e-mail para todos os `ADMIN` de
  uma vez, com o estado atual do serviço. Série manda **um** aviso, na primeira ocorrência —
  doze e-mails por uma assinatura semanal fariam o admin parar de ler.
- **`instanteDoServico`** (`lib/format.ts`) é o único jeito certo de achar a hora em que o
  serviço começa: `data` é date-only ao meio-dia UTC e `inicioMin` é hora de Brasília, então
  somar os dois dá 12 h de erro. `cliente-actions.ts` ainda soma os dois na janela de
  cancelamento sem custo, e por isso ela é ~9 h mais generosa do que as 24 h configuradas.
- **Dashboards** (`/admin/dashboards`): período, serviço e cidade filtram a página inteira
  (`lib/admin/filtros.ts`); assinatura e classificação, só as diaristas. "Trouxe" é comissão +
  mensalidades pagas (`lib/admin/diaristas.ts`), mas com filtro de serviço ou cidade as mensalidades
  saem da conta. Passeio de dog walker não soma como diária. Cidade agrupa por `chaveCidade`.
- **Ranking interno** (`lib/ranking`): 100 pontos divididos entre avaliação (50), serviços
  concluídos (20), ofertas aceitas (20) e ausência de cancelamento próprio (10). Define a ordem
  da fila de ofertas e aparece **só** em `/admin/ranking` — a cliente e a própria profissional
  nunca veem esse número. É calculado na leitura, sem coluna para desatualizar.
- **Profissional preferida** (`Booking.preferidaId`): a cliente escolhe entre quem já concluiu um
  serviço para ela. Vai para o topo da fila, mas passa pelos mesmos filtros de elegibilidade —
  se não estiver disponível no horário, a fila normal assume.
- **Pós-obra é somente sob análise** (desde 18/12/2026). Sem preço de tabela (`TABELA_BASE.POS_OBRA`
  vazio) e sem agendamento pelo site: `SOB_ANALISE` em `lib/pricing/tabela.ts` faz o `/agendar`
  trocar o formulário pelo contato com a equipe (com o roteiro de `ROTEIRO_POS_OBRA`), a capa
  mostra "somente sob análise", e o schema de agendamento **recusa** o tipo — esconder o botão
  não basta. `Booking.detalhesPosObra` e `Address.metragem` ficam só para os serviços antigos.
  As `PricingRule` de pós-obra que já estão no banco não são lidas por ninguém; `npm run db:precos`
  as apaga.
- **Horário de início depende da duração** (`lib/horarios.ts`, usado pelo formulário e pelo
  schema): diária de **4 h só em dois turnos, 8h–12h ou 13h–17h**; **6 h e 8 h dentro do horário
  comercial, 8h às 18h** (início em passos de 30 min, terminando até 18h). Passeio do dog walker
  tem horário livre. Série já criada mantém o horário que tinha.
- **Dog walker**: vendido por passeio (30 min ou 1 h), não por hora, e fora da tabela da capa.
  Sábado e domingo custam 30% a mais (`ACRESCIMO_FIM_DE_SEMANA` em `lib/pricing/tabela.ts`).
  O acréscimo é recalculado no servidor a partir da data gravada — o formulário só o exibe.
