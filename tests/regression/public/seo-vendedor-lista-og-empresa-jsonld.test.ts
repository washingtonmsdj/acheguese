import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 10: perfil do vendedor com SEO próprio; lista territorial de
// classificados coberta pelo TerritorialSEO; og:image de empresa sem
// foto externa inventada nem dimensões/tipo falsos; JSON-LD de
// evento (Event) e classificado (Product/Offer) com serialização segura.
describe("SEO vendedor/lista/og empresa/JSON-LD (onda 10)", () => {
  it("vendedor: SEO profile com canonical buildSellerUrl, avatar e noindex nos estados vazios", () => {
    const src = read("src/modules/classifieds/pages/VendedorPerfilPage.tsx");
    expect(src).toContain("classifiedUrlService.buildSellerUrl(vendedor.id)");
    expect(src).toContain('type="profile"');
    expect(src).toContain("image={vendedor.avatar_url || undefined}");
    expect(src).toContain('<SEO title="Vendedor não encontrado" noIndex />');
    expect(src).toContain('"@type": "ProfilePage"');
  });

  it("lista territorial de classificados: TerritorialLayout emite TerritorialSEO e copy do módulo existe", () => {
    const layout = read("src/core/routing/components/TerritorialLayout.tsx");
    expect(layout).toContain("<TerritorialSEO resolved={resolved} baseUrl={baseUrl} />");
    const meta = read("src/core/routing/seo/buildTerritorialMetadata.ts");
    expect(meta).toContain("classificados: {");
    expect(meta).toContain("label: 'Classificados'");
  });

  it("og empresa: fallback de marca, sem dimensões inventadas, tipo derivado da extensão", () => {
    const src = read("src/core/business/components/seo/BusinessSEO.tsx");
    expect(src).toContain('buildPublicAbsoluteUrl("/og-image.png")');
    expect(src).not.toContain("images.unsplash.com");
    expect(src).not.toContain("og:image:width");
    expect(src).not.toContain('content="image/jpeg"');
    expect(src).toContain("rating >= 1");
    expect(src).toContain("rating <= 5");
  });

  it("JSON-LD evento e classificado com serialização segura", () => {
    const event = read("src/modules/community-events/pages/EventDetailPage.tsx");
    expect(event).toContain("'@type': 'Event'");
    expect(event).toContain("EventCancelled");
    expect(event).toContain("VirtualLocation");
    const classified = read("src/modules/classifieds/pages/ClassificadoDetailPage.tsx");
    expect(classified).toContain('"@type": "Product"');
    expect(classified).toContain('priceCurrency: "BRL"');
    expect(classified).toContain("https://schema.org/OutOfStock");
    const seo = read("src/shared/components/seo/SEO.tsx");
    expect(seo).toContain("structuredData");
    expect(seo).toContain('type="application/ld+json"');
  });
});
