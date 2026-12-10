import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PlanosResumo } from "@/components/planos-resumo";
import { SERVICOS } from "@/lib/servicos";
import { getSettingNumber } from "@/lib/settings";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Seja profissional" };

export default async function SejaProfissionalPage() {
  const taxaPct = await getSettingNumber("TAXA_PLATAFORMA_PCT", 15);

  return (
    <article>
      {/* "na plataforma" soava a emprego. Ela trabalha por conta própria e recebe os
          serviços por aqui — a diferença é o que mantém a relação sem vínculo. */}
      <h1 className="titulo text-3xl text-marinho-900">
        Trabalhe por conta própria e receba serviços perto de você
      </h1>
      <p className="mt-4 text-areia-700">
        Você define onde atende, o que faz e quando está disponível. A plataforma leva os serviços até você,
        cuida do pagamento do cliente e faz o repasse após a conclusão.
      </p>

      {/* A capa vende cinco serviços, mas esta página falava só de limpeza: quem passeia
          com cães lia o texto e concluía que não havia trabalho aqui para ela. */}
      <h2 className="mt-8 titulo-secao text-xl text-areia-900">O que dá para fazer por aqui</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {SERVICOS.map((s) => (
          <li key={s.tipo} className="rounded-cartao border border-areia-200 bg-white p-4">
            <h3 className="font-medium text-marinho-900">{s.nome}</h3>
            <p className="mt-1 text-sm text-areia-600">{s.resumo}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-areia-600">
        Você marca no cadastro quais desses serviços quer receber — e só recebe ofertas dos que escolher.
      </p>

      <h2 className="mt-8 titulo-secao text-xl text-areia-900">Como funciona para você</h2>
      <ul className="mt-3 space-y-2 text-areia-700">
        <li>• Cadastro gratuito, com documento e foto — aprovação manual antes de aparecer para os clientes.</li>
        <li>• Você escolhe as cidades que quer atender, no Paraná ou no litoral de Santa Catarina.</li>
        <li>• Agenda com disponibilidade recorrente e bloqueios pontuais.</li>
        <li>• Receba ofertas e aceite só o que couber na sua rotina — recusar não bloqueia sua conta.</li>
        <li>• O repasse cai por Pix na sua chave pessoal, depois que o serviço é concluído.</li>
        <li>• Sem exclusividade e sem vínculo: a plataforma não é sua empregadora.</li>
      </ul>

      {/* O preço aparece antes do cadastro de propósito: ela manda documento e foto para
          entrar, e descobrir a mensalidade só depois da aprovação seria pegadinha. */}
      <PlanosResumo taxaPct={taxaPct} className="mt-8" />

      <div className="mt-8">
        <Link href="/cadastro/profissional" className={cn(buttonVariants({ size: "lg" }))}>
          Começar meu cadastro
        </Link>
      </div>
    </article>
  );
}
