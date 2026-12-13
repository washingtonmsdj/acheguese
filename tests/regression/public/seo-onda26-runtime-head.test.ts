import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 26: trava estatica da prova de runtime das superficies
// territoriais publicas (hub da cidade, hub do grupo, hub de bairro
// membro, modulo Empresas no territorio e detalhe de empresa). A prova
// de runtime vive em tests/e2e/seo-onda26-runtime-head.spec.ts; esta
// trava garante que (1) os formatos de titulo do SSOT
// buildTerritorialMetadata seguem os que a spec espera em runtime,
// (2) o hub da cidade emite canonical pela policy (defeito achado por
// esta onda) e (3) a spec cobre as 5 superficies reusando o helper.
describe("SEO onda 26 — formatos de titulo do SSOT territorial", () => {
  const builder = readFileSync(
    "src/core/routing/seo/buildTerritorialMetadata.ts",
    "utf8",
  );

  it("hub de location sem modulo: '<Nome> | Achegue-se'", () => {
    expect(builder).toContain("`${location.name} | ${BRAND}`");
  });

  it("hub de grupo sem modulo: '<Nome do grupo> | Achegue-se'", () => {
    expect(builder).toContain("`${group.name} | ${BRAND}`");
  });

  it("com modulo: 'Achegue-se <Nome> | <Rotulo> em <Cidade>'", () => {
    expect(builder).toContain(
      "`${BRAND} ${group.name} | ${copy.label} em ${cityName}`",
    );
    expect(builder).toContain(
      "`${BRAND} ${location.name} | ${copy.label} em ${cityName}`",
    );
  });

  it("rotulo do modulo empresas no SSOT e 'Empresas'", () => {
    expect(builder).toContain("empresas: {");
    expect(builder).toContain("label: 'Empresas'");
  });
});

describe("SEO onda 26 — hub da cidade emite canonical pela policy", () => {
  // A prova de runtime desta onda achou: /ba/salvador (hub da cidade,
  // indexavel e presente no sitemap) renderiza o TerritoryCityEntry,
  // que emitia so o <title> — nenhum canonical. As demais superficies
  // publicas indexaveis emitem canonical proprio. O ramo city-entry do
  // TerritorialLayout passa a renderizar o TerritorialFallbackSEO
  // (canonical + robots da resolveSeoPolicy, o SSOT) junto da entrada.
  const layout = readFileSync(
    "src/core/routing/components/TerritorialLayout.tsx",
    "utf8",
  );

  it("TerritorialLayout importa o TerritorialFallbackSEO", () => {
    expect(layout).toContain("TerritorialFallbackSEO");
  });

  it("ramo city-entry renderiza o fallback SEO antes da entrada da cidade", () => {
    const branch = layout.indexOf('launchAccess === "city-entry"');
    const fallback = layout.indexOf("<TerritorialFallbackSEO", branch);
    const entry = layout.indexOf("<TerritoryCityEntry", branch);
    expect(branch).toBeGreaterThan(-1);
    expect(fallback).toBeGreaterThan(branch);
    expect(entry).toBeGreaterThan(fallback);
  });

  it("TerritoryCityEntry emite o titulo '<Cidade> | Achegue-se'", () => {
    const entry = readFileSync(
      "src/core/routing/components/TerritoryCityEntry.tsx",
      "utf8",
    );
    expect(entry).toContain("<title>{`${cityName} | Achegue-se`}</title>");
  });

  it("TerritorialFallbackSEO emite canonical e robots da policy", () => {
    const seo = readFileSync("src/core/routing/seo/TerritorialSEO.tsx", "utf8");
    expect(seo).toContain("export function TerritorialFallbackSEO");
    expect(seo).toContain('<link rel="canonical" href={canonical} />');
    expect(seo).toContain('<meta name="robots" content={policy.robots} />');
  });
});

describe("SEO onda 26 — detalhe de empresa emite o titulo pelo BusinessSEO", () => {
  it("BusinessSEO monta '<Nome> | Achegue-se' e canonical absoluto", () => {
    const seo = readFileSync(
      "src/core/business/components/seo/BusinessSEO.tsx",
      "utf8",
    );
    expect(seo).toContain("const title = `${name} | Achegue-se`;");
    expect(seo).toContain('<link rel="canonical" href={absoluteUrl} />');
  });
});

describe("SEO onda 26 — spec de runtime cobre as 5 superficies territoriais", () => {
  const spec = readFileSync(
    "tests/e2e/seo-onda26-runtime-head.spec.ts",
    "utf8",
  );

  it("spec importa o helper compartilhado", () => {
    expect(spec).toContain('from "./seo-runtime-head-helper"');
  });

  it("spec cobre cidade, grupo, bairro, modulo empresas e detalhe", () => {
    for (const route of [
      '"/ba/salvador"',
      '"Complexo do Nordeste de Amaralina | Achegue-se"',
      '"/ba/salvador/nordeste-de-amaralina"',
      '"Nordeste de Amaralina | Achegue-se"',
      '`${GROUP_PATH}/empresas`',
      '"Achegue-se Complexo do Nordeste de Amaralina | Empresas em Salvador"',
      '"Padaria Fixture | Achegue-se"',
    ]) {
      expect(spec).toContain(route);
    }
  });

  it("spec declara as fixtures do PostgREST (nada de dado inventado no produto)", () => {
    expect(spec).toContain("fixture-city-salvador");
    expect(spec).toContain("fixture-group-complexo");
    expect(spec).toContain("get_public_business_snapshot_by_slug");
  });
});
