import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 30: trava estatica da prova de runtime do CONTEUDO do
// JSON-LD do detalhe de empresa (BusinessSEO -> LocalBusiness +
// BreadcrumbList). A prova vive em
// tests/e2e/seo-onda30-runtime-head.spec.ts; esta trava garante que
// (1) o BusinessSEO segue emitindo os campos do LocalBusiness com
// os portoes fail-closed (geo na faixa, aggregateRating so com nota
// valida e reviewCount > 0, openingHours so de dia aberto com
// horario valido), (2) o parser de territorio da URL reconhece a
// forma territory-first canonica (correcao desta onda: o item
// "Empresas" do breadcrumb aponta pra listagem da cidade, nao pro
// fallback "/empresas") e (3) a spec cobre o snapshot completo e o
// minimo reusando o helper e parseando o JSON-LD do DOM.
describe("SEO onda 30 — BusinessSEO emite o LocalBusiness com portoes", () => {
  const seo = readFileSync(
    "src/core/business/components/seo/BusinessSEO.tsx",
    "utf8",
  );

  it("emite LocalBusiness e BreadcrumbList como scripts ld+json", () => {
    expect(seo).toContain('"@type": schemaType');
    expect(seo).toContain('"@type": "BreadcrumbList"');
    expect(seo.match(/application\/ld\+json/g)).toHaveLength(2);
    expect(seo).toContain("schemaType = \"LocalBusiness\"");
  });

  it("aggregateRating so com nota em [1,5] e reviewCount > 0", () => {
    expect(seo).toContain("rating >= 1");
    expect(seo).toContain("rating <= 5");
    expect(seo).toContain("reviewCount > 0");
    expect(seo).toContain('"@type": "AggregateRating"');
  });

  it("geo so com coordenadas finitas dentro da faixa", () => {
    expect(seo).toContain("Number.isFinite(latitude)");
    expect(seo).toContain("Math.abs(latitude) <= 90");
    expect(seo).toContain("Math.abs(longitude) <= 180");
  });

  it("openingHours formata 'Mo 07:00-19:00' e pula dia fechado", () => {
    expect(seo).toContain("getSchemaDayName(day)");
    expect(seo).toContain("hours.push(`${schemaDay} ${schedule.open}-${schedule.close}`)");
    expect(seo).toContain('return "Mo"');
    expect(seo).toContain('return "Su"');
  });

  it("endereco monta PostalAddress com cidade/UF resolvidos", () => {
    expect(seo).toContain('"@type": "PostalAddress"');
    expect(seo).toContain("streetAddress: address");
    expect(seo).toContain("addressCountry: country");
  });

  it("contato so entra quando a prop existe (snapshot publico zera)", () => {
    expect(seo).toContain("...(phone && { telephone: phone })");
    expect(seo).toContain("...(email && { email })");
    expect(seo).toContain("...(website && isAbsoluteUrl(website) && { sameAs: [website] })");
  });
});

describe("SEO onda 30 — parser reconhece a URL territory-first", () => {
  const seo = readFileSync(
    "src/core/business/components/seo/BusinessSEO.tsx",
    "utf8",
  );

  it("ramo territory-first le estado/cidade antes do modulo", () => {
    expect(seo).toContain("if (moduleIndex >= 2) {");
    expect(seo).toContain("state: parts[0]");
    expect(seo).toContain("city: parts[1]");
  });

  it("breadcrumb usa a listagem da cidade quando o parse resolve", () => {
    expect(seo).toContain(
      "buildBusinessCityListingUrl(parsedTerritory.state, parsedTerritory.city)",
    );
    expect(seo).toContain('? buildBusinessCityListingUrl');
  });

  it("listagem da cidade no SSOT e '/ba/salvador/empresas'", () => {
    const spec = readFileSync(
      "src/core/business/utils/__tests__/businessPublicUrls.spec.ts",
      "utf8",
    );
    expect(spec).toContain(
      "expect(buildBusinessCityListingUrl('ba', 'salvador')).toBe('/ba/salvador/empresas')",
    );
  });
});

describe("SEO onda 30 — snapshot publico sem contato (privacidade)", () => {
  const rpc = readFileSync(
    "src/core/business/services/PublicSnapshotRpcService.ts",
    "utf8",
  );

  it("normalizacao publica zera phone/whatsapp/email", () => {
    expect(rpc).toContain("phone: undefined");
    expect(rpc).toContain("whatsapp: undefined");
    expect(rpc).toContain("email: undefined");
  });

  it("contato volta so pelo canal de visibilidade autenticada", () => {
    expect(rpc).toContain("attachAuthenticatedBusinessContact");
    expect(rpc).toContain("EntityContactService.getVisibleForEntity");
  });
});

describe("SEO onda 30 — spec de runtime cobre o detalhe de empresa", () => {
  const spec = readFileSync(
    "tests/e2e/seo-onda30-runtime-head.spec.ts",
    "utf8",
  );

  it("spec importa o helper compartilhado e parseia o ld+json do DOM", () => {
    expect(spec).toContain('from "./seo-runtime-head-helper"');
    expect(spec).toContain('script[type="application/ld+json"]');
    expect(spec).toContain("JSON.parse(text)");
  });

  it("spec cobre snapshot completo e snapshot minimo", () => {
    expect(spec).toContain(
      "snapshot completo emite LocalBusiness integral, sem contato publico",
    );
    expect(spec).toContain(
      "snapshot minimo nao inventa reputacao, horario nem pagamento",
    );
  });

  it("spec trava a listagem da cidade no breadcrumb e a ausencia de contato", () => {
    expect(spec).toContain("item: `${ORIGIN}/ba/salvador/empresas`");
    expect(spec).toContain('"sem telephone no snapshot publico"');
    expect(spec).toContain('"sem email no snapshot publico"');
  });

  it("spec declara as fixtures do PostgREST (nada de dado inventado no produto)", () => {
    expect(spec).toContain("get_public_business_snapshot_by_slug");
    expect(spec).toContain("padaria-fixture");
    expect(spec).toContain("fixture.example");
  });
});
