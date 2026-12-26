"use client";

import { useActionState, useState, type ReactNode } from "react";
import Image from "next/image";
import { criarAgendamento } from "@/lib/bookings/actions";
import type { FormState } from "@/lib/auth/actions";
import { RECORRENCIAS } from "@/lib/validation/agendamento";
import { SERVICOS, ROTEIRO_POS_OBRA, MENSAGEM_POS_OBRA, servicoPorTipo } from "@/lib/servicos";
import {
  ACRESCIMO_FIM_DE_SEMANA,
  duracoesDisponiveis,
  duracoesPublicadas,
  ehFimDeSemana,
  ehSobAnalise,
  precoNoDia,
  type Duracao,
} from "@/lib/pricing/tabela";
import { horariosPermitidos, MENSAGEM_HORARIO } from "@/lib/horarios";
import { formatBRLRedondo, formatDuracao, formatNota, horaParaMinutos, minutosParaHora } from "@/lib/format";
import type { AreaComPrecos } from "@/lib/pricing/vitrine";
import { ATENDIMENTO, linkAtendimento } from "@/lib/marca";
import { buttonVariants } from "@/components/ui/button";
import { areaDoEndereco, CIDADES_PR, CIDADES_SC } from "@/lib/regioes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ServiceType } from "@/generated/prisma/enums";

type Endereco = {
  id: string;
  apelido: string | null;
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
};

type Profissional = { id: string; nome: string; servicos: number; minhaNota: number | null };

function Erro({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-red-700">{msg}</p> : null;
}

const campoSelect =
  "flex h-10 w-full rounded-botao border border-areia-300 bg-white px-3 text-sm text-areia-900 focus-visible:border-marinho-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho-600/25";

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-cartao border border-areia-200 bg-white p-5 sm:p-6">
      <legend className="titulo-secao px-1 text-areia-900">{titulo}</legend>
      <div className="mt-4 space-y-4">{children}</div>
    </fieldset>
  );
}

export function AgendarForm({
  enderecos,
  areas,
  profissionais,
  tipoInicial,
  tipoPessoa,
  documentoPendente,
}: {
  enderecos: Endereco[];
  areas: AreaComPrecos[];
  profissionais: Profissional[];
  tipoInicial: ServiceType;
  tipoPessoa: "PF" | "PJ";
  documentoPendente: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(criarAgendamento, undefined);
  const e = state?.errors ?? {};
  const raw = state?.values ?? {};
  const v = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");

  const [tipo, setTipo] = useState<ServiceType>((v("tipoServico") as ServiceType) || tipoInicial);
  const [duracao, setDuracao] = useState<Duracao>((Number(v("duracaoMinutos")) as Duracao) || 240);
  const [data, setData] = useState<string>(v("data"));
  const [enderecoId, setEnderecoId] = useState<string>(enderecos[0]?.id ?? "novo");
  const [cidadeNova, setCidadeNova] = useState<string>(v("cidade"));
  const [bairroNovo, setBairroNovo] = useState<string>(v("bairro"));
  const [inicio, setInicio] = useState<string>(v("inicio") || "08:00");
  const usarNovo = enderecoId === "novo";
  const sobAnalise = ehSobAnalise(tipo);

  // O resumo precisa bater com o que o servidor vai cobrar: os preços vêm do banco e a
  // área é achada pela mesma regra de lá. Enquanto a cidade do endereço novo não é
  // escolhida, fica a tabela de Curitiba, com o aviso embaixo.
  const enderecoSalvo = usarNovo ? undefined : enderecos.find((en) => en.id === enderecoId);
  const cidadeEscolhida = usarNovo ? cidadeNova : (enderecoSalvo?.cidade ?? "");
  const area = areaDoEndereco(
    areas,
    cidadeEscolhida || "Curitiba",
    usarNovo ? bairroNovo : enderecoSalvo?.bairro,
  );
  const precos = area?.precos ?? {};

  // Região sem o serviço: mantém as durações na tela e o resumo avisa que não há preço.
  const publicadas = duracoesPublicadas(precos, tipo);
  const disponiveis = publicadas.length ? publicadas : duracoesDisponiveis(tipo);
  // Se a duração marcada não é vendida no serviço novo, cai para a maior disponível.
  const duracaoEfetiva = disponiveis.includes(duracao) ? duracao : disponiveis[disponiveis.length - 1];
  // Diária de 4 h só de manhã ou de tarde; 6 h e 8 h dentro do horário comercial. Se o
  // horário escolhido deixa de valer ao trocar a duração, vai para o primeiro permitido.
  const inicios = duracaoEfetiva ? horariosPermitidos(duracaoEfetiva) : null;
  const inicioEfetivo =
    inicios && !inicios.includes(horaParaMinutos(inicio)) ? minutosParaHora(inicios[0]) : inicio;
  // A data entra no cálculo porque o passeio custa mais no fim de semana. O servidor
  // recalcula de qualquer jeito; aqui é só para o cliente ver o preço certo antes de pagar.
  const total = sobAnalise ? null : precoNoDia(precos, tipo, duracaoEfetiva, data || undefined);
  const acrescimoFds = ACRESCIMO_FIM_DE_SEMANA[tipo];
  const fdsAplicado = !!acrescimoFds && !!data && ehFimDeSemana(data);

  function trocarTipo(novo: ServiceType) {
    setTipo(novo);
    const permitidas = duracoesDisponiveis(novo);
    if (permitidas.length && !permitidas.includes(duracao)) setDuracao(permitidas[permitidas.length - 1]);
  }

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
      <div className="space-y-5">
        <Secao titulo="Qual serviço">
          <div className="grid gap-3 sm:grid-cols-2">
            {SERVICOS.map((s) => {
              const ativo = tipo === s.tipo;
              return (
                <label
                  key={s.tipo}
                  className={cn(
                    "flex cursor-pointer gap-3 overflow-hidden rounded-botao border p-2 transition-colors",
                    ativo
                      ? "border-marinho-600 bg-marinho-50 ring-1 ring-marinho-600"
                      : "border-areia-200 hover:border-areia-300",
                  )}
                >
                  <input
                    type="radio"
                    name="tipoServico"
                    value={s.tipo}
                    checked={ativo}
                    onChange={() => trocarTipo(s.tipo)}
                    className="sr-only"
                  />
                  <Image
                    src={s.foto}
                    alt=""
                    width={160}
                    height={160}
                    className="size-16 shrink-0 rounded-md object-cover"
                  />
                  <span className="min-w-0 py-0.5">
                    <span
                      className={cn(
                        "block text-sm font-medium",
                        ativo ? "text-marinho-900" : "text-areia-800",
                      )}
                    >
                      {s.nome}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-areia-600">{s.resumo}</span>
                  </span>
                </label>
              );
            })}
          </div>
          <Erro msg={e.tipoServico?.[0]} />

          {!sobAnalise && (
            <div>
              <Label>Duração</Label>
              <div className="mt-1.5 flex gap-1.5">
                {disponiveis.map((h) => {
                  const ativo = duracaoEfetiva === h;
                  return (
                    <label
                      key={h}
                      className={cn(
                        "flex h-10 flex-1 cursor-pointer items-center justify-center rounded-botao border text-sm transition-colors",
                        ativo
                          ? "border-marinho-700 bg-marinho-700 font-medium text-white"
                          : "border-areia-200 text-areia-600 hover:border-areia-300",
                      )}
                    >
                      <input
                        type="radio"
                        name="duracaoMinutos"
                        value={h}
                        checked={ativo}
                        onChange={() => setDuracao(h)}
                        className="sr-only"
                      />
                      {formatDuracao(h)}
                    </label>
                  );
                })}
              </div>
              {!!acrescimoFds && (
                <p className="mt-2 text-xs leading-relaxed text-areia-500">
                  No sábado e no domingo o passeio custa{" "}
                  {Math.round(acrescimoFds * 100)}% a mais. O valor ao lado já considera a data escolhida.
                </p>
              )}
              <Erro msg={e.duracaoMinutos?.[0]} />
            </div>
          )}
        </Secao>

        {sobAnalise ? (
          <Secao titulo="Somente sob análise">
            <p className="text-sm leading-relaxed text-areia-600">
              Pós-obra varia demais de um imóvel para outro, então não tem preço de tabela nem
              agendamento pelo site. Fale com a gente por {ATENDIMENTO.canal}: a equipe entende a obra e
              passa o valor antes de qualquer cobrança.
            </p>

            <div className="rounded-botao border border-marinho-200 bg-marinho-50 p-4">
              <p className="text-sm font-medium text-marinho-900">Para agilizar, conte na mensagem:</p>
              <ul className="mt-2 space-y-1">
                {ROTEIRO_POS_OBRA.map((item) => (
                  <li key={item} className="flex gap-2 text-sm leading-relaxed text-marinho-800">
                    <span aria-hidden="true" className="select-none text-marinho-400">
                      —
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <a
              href={linkAtendimento(MENSAGEM_POS_OBRA)}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
            >
              Pedir orçamento por {ATENDIMENTO.canal}
            </a>
            <p className="text-xs text-areia-500">{ATENDIMENTO.endereco}</p>
          </Secao>
        ) : (
          <>
          <Secao titulo="Onde">
            {enderecos.map((en) => (
              <label key={en.id} className="flex items-start gap-2.5 text-sm text-areia-700">
                <input
                  type="radio"
                  name="enderecoId"
                  value={en.id}
                  checked={enderecoId === en.id}
                  onChange={() => setEnderecoId(en.id)}
                  className="mt-1 accent-marinho-700"
                />
                <span>
                  {en.apelido ? `${en.apelido} — ` : ""}
                  {en.logradouro}, {en.numero}, {en.bairro}, {en.cidade}
                </span>
              </label>
            ))}
            <label className="flex items-center gap-2.5 text-sm text-areia-700">
              <input
                type="radio"
                name="enderecoId"
                value="novo"
                checked={usarNovo}
                onChange={() => setEnderecoId("novo")}
                className="accent-marinho-700"
              />
              Usar um endereço novo
            </label>

            {usarNovo && (
              <div className="grid gap-3 rounded-botao border border-areia-200 bg-areia-50 p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cep">CEP</Label>
                  <Input
                    id="cep"
                    name="cep"
                    defaultValue={v("cep")}
                    inputMode="numeric"
                    placeholder="80000-000"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cidade">Cidade</Label>
                  {/* Lista, e não campo livre: digitado à mão vinha "Araucaria" sem acento e o
                      agendamento era recusado como fora da área. Aqui também é onde a cliente
                      vê que a cidade dela é atendida. */}
                  <select
                    id="cidade"
                    name="cidade"
                    value={cidadeNova}
                    onChange={(ev) => setCidadeNova(ev.target.value)}
                    className={campoSelect}
                    required
                  >
                    <option value="">Selecione a cidade</option>
                    <optgroup label="Curitiba e Região Metropolitana">
                      {CIDADES_PR.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Litoral de Santa Catarina">
                      {CIDADES_SC.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="logradouro">Rua</Label>
                  <Input id="logradouro" name="logradouro" defaultValue={v("logradouro")} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="numero">Número</Label>
                  <Input id="numero" name="numero" defaultValue={v("numero")} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="complemento">Complemento (opcional)</Label>
                  <Input id="complemento" name="complemento" defaultValue={v("complemento")} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bairro">Bairro</Label>
                  <Input
                    id="bairro"
                    name="bairro"
                    value={bairroNovo}
                    onChange={(ev) => setBairroNovo(ev.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="referencia">Ponto de referência (opcional)</Label>
                  <Input id="referencia" name="referencia" defaultValue={v("referencia")} />
                </div>
              </div>
            )}
            <Erro msg={e.cidade?.[0] ?? e.enderecoId?.[0]} />
          </Secao>

          <Secao titulo="Quando">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="data">Data</Label>
                <Input
                  id="data"
                  name="data"
                  type="date"
                  value={data}
                  onChange={(ev) => setData(ev.target.value)}
                  required
                />
                <Erro msg={e.data?.[0]} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inicio">{duracaoEfetiva === 240 ? "Turno" : "Começa às"}</Label>
                {inicios ? (
                  <select
                    id="inicio"
                    name="inicio"
                    value={inicioEfetivo}
                    onChange={(ev) => setInicio(ev.target.value)}
                    className={campoSelect}
                  >
                    {inicios.map((m) => (
                      <option key={m} value={minutosParaHora(m)}>
                        {duracaoEfetiva === 240
                          ? `${m < 12 * 60 ? "Manhã" : "Tarde"}, ${m / 60}h às ${(m + 240) / 60}h`
                          : `${minutosParaHora(m)} (termina ${minutosParaHora(m + duracaoEfetiva)})`}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id="inicio"
                    name="inicio"
                    type="time"
                    value={inicio}
                    onChange={(ev) => setInicio(ev.target.value)}
                    required
                  />
                )}
                <Erro msg={e.inicio?.[0]} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="recorrencia">Repete</Label>
                <select
                  id="recorrencia"
                  name="recorrencia"
                  defaultValue={v("recorrencia") || "AVULSA"}
                  className={campoSelect}
                >
                  {RECORRENCIAS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </Secao>

          <Secao titulo="Quem atende">
            {profissionais.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="preferidaId">Profissional preferida</Label>
                <select
                  id="preferidaId"
                  name="preferidaId"
                  defaultValue={v("preferidaId")}
                  className={campoSelect}
                >
                  <option value="">Sem preferência — a plataforma escolhe</option>
                  {profissionais.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} ({p.servicos} {p.servicos === 1 ? "serviço" : "serviços"}
                      {p.minhaNota ? `, você deu ${formatNota(p.minhaNota)}` : ""})
                    </option>
                  ))}
                </select>
                <p className="text-xs leading-relaxed text-areia-500">
                  Ela recebe a oferta primeiro. Se não puder atender nesse horário, a plataforma chama outra
                  profissional e avisa você.
                </p>
                <Erro msg={e.preferidaId?.[0]} />
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-areia-600">
                A plataforma escolhe entre as profissionais aprovadas que atendem sua região nesse horário.
                Depois do primeiro serviço concluído, você pode pedir a mesma profissional nos próximos.
              </p>
            )}
          </Secao>

          <Secao titulo="Pagamento">
            {documentoPendente && (
              <div className="space-y-1.5">
                <Label htmlFor="documento">{tipoPessoa === "PJ" ? "CNPJ" : "CPF"}</Label>
                <Input
                  id="documento"
                  name="documento"
                  inputMode="numeric"
                  defaultValue={v("documento")}
                  placeholder={tipoPessoa === "PJ" ? "00.000.000/0000-00" : "000.000.000-00"}
                  required
                />
                <p className="text-sm text-areia-600">
                  A instituição de pagamento exige o documento de quem paga para emitir a cobrança.
                  Pedimos uma vez só.
                </p>
                <Erro msg={e.documento?.[0]} />
              </div>
            )}
            <div className="space-y-1.5">
              <span className="text-sm font-medium text-areia-800">Forma de pagamento</span>
              <div role="radiogroup" aria-label="Forma de pagamento" className="grid grid-cols-2 gap-2">
                {[
                  { value: "PIX", label: "Pix" },
                  { value: "CARTAO", label: "Cartão de crédito" },
                ].map((m) => (
                  <label
                    key={m.value}
                    className="flex min-h-11 cursor-pointer items-center justify-center rounded-botao border border-areia-200 px-3 text-center text-sm text-areia-600 transition-colors hover:border-areia-300 has-checked:border-marinho-700 has-checked:bg-marinho-700 has-checked:font-medium has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-marinho-400"
                  >
                    <input
                      type="radio"
                      name="metodoPagamento"
                      value={m.value}
                      defaultChecked={(v("metodoPagamento") || "PIX") === m.value}
                      className="sr-only"
                    />
                    {m.label}
                  </label>
                ))}
              </div>
              <p className="text-xs text-areia-600">Você só paga depois que uma profissional aceitar.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="observacoes">Alguma observação para a profissional?</Label>
              <Textarea
                id="observacoes"
                name="observacoes"
                defaultValue={v("observacoes")}
                maxLength={500}
                placeholder="Tenho um cachorro; a chave fica com o porteiro; comece pela cozinha…"
              />
            </div>
          </Secao>
          </>
        )}
      </div>

      {/* Resumo ------------------------------------------------------------ */}
      <aside className="lg:sticky lg:top-24">
        <div className="overflow-hidden rounded-cartao border border-areia-200 bg-white shadow-[0_18px_40px_-24px_rgb(15_43_76_/_0.28)]">
          <Image
            src={servicoPorTipo(tipo).foto}
            alt=""
            width={640}
            height={360}
            className="aspect-[16/9] w-full object-cover"
          />
          <div className="p-5">
            <p className="text-sm text-areia-600">
              {servicoPorTipo(tipo).nome}
              {sobAnalise ? "" : `, ${formatDuracao(duracaoEfetiva)}`}
            </p>
            <p key={total} className="troca numeros titulo mt-2 text-4xl text-marinho-900">
              {total !== null ? formatBRLRedondo(total) : sobAnalise ? "Sob análise" : "Indisponível"}
            </p>
            <p className="mt-1 text-xs text-areia-500">
              {sobAnalise
                ? `O valor sai depois de a equipe entender a obra, por ${ATENDIMENTO.canal}.`
                : total === null
                  ? `Não temos esse serviço em ${cidadeEscolhida || "Curitiba"} no momento.`
                  : cidadeEscolhida
                    ? `Valor de ${area?.cidade ?? cidadeEscolhida}.`
                    : "Valor de Curitiba. Escolha a cidade para ver o da sua região."}
              {fdsAplicado ? " Já com os 30% de fim de semana." : ""}
            </p>
            {!sobAnalise && inicios && (
              <p className="mt-2 text-xs text-areia-500">
                {duracaoEfetiva === 240 ? MENSAGEM_HORARIO["4h"] : MENSAGEM_HORARIO.comercial}
              </p>
            )}

            {state?.message && (
              <p className="mt-4 rounded-botao bg-laranja-50 p-3 text-sm leading-relaxed text-laranja-700">
                {state.message}
              </p>
            )}

            {sobAnalise ? (
              <a
                href={linkAtendimento(MENSAGEM_POS_OBRA)}
                target="_blank"
                rel="noreferrer"
                className={cn(buttonVariants({ size: "lg" }), "mt-5 w-full")}
              >
                Falar por {ATENDIMENTO.canal}
              </a>
            ) : (
              <>
                <Button type="submit" disabled={pending} size="lg" className="mt-5 w-full">
                  {pending ? "Agendando…" : "Confirmar agendamento"}
                </Button>
                <p className="mt-3 text-xs leading-relaxed text-areia-500">
                  Nada é cobrado agora. Assim que uma profissional aceitar, a cobrança chega para você
                  pagar — e o horário fica reservado enquanto isso.
                </p>
              </>
            )}
          </div>
        </div>
      </aside>
    </form>
  );
}
