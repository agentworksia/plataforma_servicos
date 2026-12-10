import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Sem isto o site não tinha robots.txt nem sitemap, e buscador nenhum sabia que ele
 * existia — a pesquisa de uma cliente voltou dizendo que não dava para confirmar que a
 * empresa era real. Para quem está desconfiado, não achar nada confirma a desconfiança.
 *
 * A área logada fica fora do índice: são telas de dados de pessoas.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/cliente/", "/profissional/", "/admin/", "/redefinir-senha"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
