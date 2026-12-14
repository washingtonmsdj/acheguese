import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Metas estáticas do index.html que SEO/TerritorialSEO/BusinessSEO reemitem
// por página: precisam de data-rh="true" pro react-helmet-async adotar a tag
// e substituir/remover, senão a da raiz duplica e vence (vem primeiro).
const HELMET_ADOPTED = [
  'name="description"',
  'property="og:title"',
  'property="og:description"',
  'property="og:type"',
  'property="og:image"',
  'property="og:locale"',
  'name="twitter:card"',
  'name="twitter:title"',
  'name="twitter:description"',
  'name="twitter:image"',
];

// Constantes de marca/verificação: válidas em toda rota e não reemitidas
// pelo Helmet — se ganharem data-rh, somem no primeiro commit do Helmet.
const HELMET_UNMANAGED = [
  'name="author"',
  'name="google-site-verification"',
  'name="twitter:site"',
];

function metaTag(html: string, attr: string): string {
  const match = html.match(new RegExp(`<meta[^>]*${attr}[^>]*/>`, "s"));
  return match?.[0] ?? "";
}

describe("SEO og:url vazamento + vagas canonical (onda 8)", () => {
  it("index.html não tem og:url estático da raiz vazando pra toda rota SPA", () => {
    expect(read("index.html")).not.toContain('property="og:url"');
  });

  it("metas reemitidas por página são adotáveis pelo Helmet (data-rh)", () => {
    const html = read("index.html");
    for (const attr of HELMET_ADOPTED) {
      expect(metaTag(html, attr), attr).toContain('data-rh="true"');
    }
  });

  it("verificação/autor/twitter:site ficam fora do Helmet (não somem)", () => {
    const html = read("index.html");
    for (const attr of HELMET_UNMANAGED) {
      const tag = metaTag(html, attr);
      expect(tag, attr).not.toBe("");
      expect(tag, attr).not.toContain("data-rh");
    }
  });

  it("lista de vagas emite canonical/og:url territorial via pageUrl", () => {
    const layout = read(
      "src/modules/classifieds/jobs/pages/VagasPublicLayout.tsx",
    );
    expect(layout).toContain("url={pageUrl}");
    const page = read("src/modules/classifieds/jobs/pages/VagasPublicPage.tsx");
    expect(page).toContain("pageUrl={moduleBasePath}");
    expect(page).toContain("jobPublicRoutes.listFromTerritoryPath");
  });

  it("detalhe de vaga emite canonical pelo slug canônico e noindex inativa", () => {
    const detail = read(
      "src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx",
    );
    expect(detail).toContain("jobPublicRoutes.detail({");
    expect(detail).toContain("url={pageUrl}");
    expect(detail).toContain(
      'noIndex={!isVagaActive(vaga) || !isLaunchSurfaceEnabled("jobs")}',
    );
    // estado não-encontrada também fora do índice
    expect(detail).toContain('title="Vaga não encontrada"');
  });
});
