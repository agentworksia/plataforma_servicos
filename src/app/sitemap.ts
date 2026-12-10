import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const PAGINAS = [
  { rota: "/", prioridade: 1 },
  { rota: "/como-funciona", prioridade: 0.8 },
  { rota: "/agendar", prioridade: 0.8 },
  { rota: "/seja-profissional", prioridade: 0.8 },
  { rota: "/contato", prioridade: 0.6 },
  { rota: "/termos", prioridade: 0.3 },
  { rota: "/privacidade", prioridade: 0.3 },
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const agora = new Date();
  return PAGINAS.map((p) => ({
    url: `${SITE_URL}${p.rota === "/" ? "" : p.rota}`,
    lastModified: agora,
    changeFrequency: "weekly",
    priority: p.prioridade,
  }));
}
