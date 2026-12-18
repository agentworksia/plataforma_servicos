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
    /** Só dígitos, com DDI: é o formato que o link do WhatsApp exige. */
    whatsapp: "5541991360162",
    whatsappExibicao: "(41) 99136-0162",
  },
} as const;

/** Link de conversa no WhatsApp, com mensagem opcional já preenchida. */
export function linkWhatsApp(mensagem?: string): string {
  const base = `https://wa.me/${MARCA.contato.whatsapp}`;
  return mensagem ? `${base}?text=${encodeURIComponent(mensagem)}` : base;
}
