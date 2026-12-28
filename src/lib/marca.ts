/**
 * Nome comercial da plataforma. Trocar aqui muda o cabeçalho, o rodapé, os títulos
 * das páginas e os e-mails — não há o nome escrito solto em nenhuma tela.
 */
export const MARCA = {
  nome: "Prime Diárias",
  descricaoCurta: "Diaristas verificadas em Curitiba e no litoral de Santa Catarina",
  regiao: "Curitiba, Região Metropolitana e litoral de Santa Catarina",
  regiaoCurta: "Curitiba e litoral de SC",
  /** Casa + risco + folha, sem o texto. Usado onde já existe o nome escrito ao lado. */
  simbolo: "/marca/simbolo.png",
  /** Marca completa, com PRIME DIÁRIAS. Para onde o nome não aparece de outro jeito. */
  logo: "/marca/prime-diarias.png",
  /**
   * Canais públicos de atendimento. Ficam aqui, e não escritos solto nas telas, porque
   * aparecem no rodapé, na página de contato, nos avisos do painel e nos documentos
   * legais — a política de privacidade promete "canais de contato da plataforma", e
   * durante um tempo esses canais não existiam em lugar nenhum do site.
   */
  contato: {
    email: "primediarias@gmail.com",
  },
} as const;

/**
 * WhatsApp com pessoas atendendo: só dígitos, com DDI (o formato do link), ou `null` enquanto não
 * houver um. É o mesmo número dos avisos automáticos: quem escreve é atendido em /admin/atendimento.
 * Preencher aqui troca o e-mail pelo WhatsApp em todas as telas e nos documentos.
 */
const WHATSAPP_ATENDIMENTO: { numero: string; exibicao: string } | null = {
  numero: "5541991360162",
  exibicao: "(41) 99136-0162",
} as { numero: string; exibicao: string } | null;

/** Onde uma pessoa responde. Use sempre isto nas telas, nunca o canal escrito à mão. */
export const ATENDIMENTO = {
  whatsapp: WHATSAPP_ATENDIMENTO,
  canal: WHATSAPP_ATENDIMENTO ? "WhatsApp" : "e-mail",
  endereco: WHATSAPP_ATENDIMENTO?.exibicao ?? MARCA.contato.email,
  horario: "de segunda a sábado, das 8h às 18h",
};

/** Link para falar com a equipe, com a mensagem já preenchida. */
export function linkAtendimento(mensagem?: string): string {
  const texto = mensagem ? encodeURIComponent(mensagem) : "";
  if (WHATSAPP_ATENDIMENTO) return `https://wa.me/${WHATSAPP_ATENDIMENTO.numero}${texto && `?text=${texto}`}`;
  return `mailto:${MARCA.contato.email}${texto && `?subject=${encodeURIComponent(`Contato pelo site da ${MARCA.nome}`)}&body=${texto}`}`;
}
