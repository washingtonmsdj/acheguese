import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { resolveSeoPolicy } from "@/core/routing/seo/territorialSeoPolicy";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 11: JobPosting só vaga ativa + módulo jobs ativo; LocalBusiness
// com openingHours no formato schema.org (Mo/Tu/...) e geo válido;
// og/twitter no detalhe de gastronomia (antes share caía no fallback de
// marca); robots de módulo pausado no territorialSeoPolicy, mesmo gate
// do sitemap. Mobilidade não tem página de detalhe de entidade: a lista
// territorial já emite og completo (imagem genérica honesta).
describe("SEO JobPosting/LocalBusiness/og/robots pausado (onda 11)", () => {
  it("robots: módulo pausado noindex, ativo e capacidade indexáveis", () => {
    // Portal ativo (decisao 2026-12-13): gastronomia/eventos/servicos
    // indexaveis; seguem pausados mobilidade/vagas/classificados/etc.
    for (const slug of [
      "mobilidade",
      "vagas",
      "classificados",
      "educacao",
      "comunidade",
    ]) {
      expect(
        resolveSeoPolicy(`/ba/salvador/pituba/${slug}`).robots,
      ).toBe("noindex, follow");
    }
    for (const slug of [
      "empresas",
      "gastronomia",
      "eventos",
      "servicos",
      "mapa",
      "perto-de-mim",
      "busca",
    ]) {
      expect(
        resolveSeoPolicy(`/ba/salvador/pituba/${slug}`).robots,
      ).toContain("index, follow");
    }
    expect(resolveSeoPolicy("/ba/salvador/pituba").robots).toContain(
      "index, follow",
    );
    const policy = read("src/core/routing/seo/territorialSeoPolicy.ts");
    expect(policy).toContain("moduleSeoRobots(productModule)");
  });

  it("JobPosting: gate ativa+jobs, remote telecommute, sem salário/jornada inventados", () => {
    const src = read(
      "src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx",
    );
    expect(src).toContain('"@type": "JobPosting"');
    expect(src).toContain(
      'if (!isVagaActive(vaga) || !isLaunchSurfaceEnabled("jobs")) return undefined;',
    );
    expect(src).toContain('jobLocationType: "TELECOMMUTE"');
    expect(src).toContain("applicantLocationRequirements");
    expect(src).toContain("validThrough");
    expect(src).toContain("hiringOrganization");
    expect(src).not.toContain("baseSalary:");
    expect(src).not.toContain('employmentType = "FULL_TIME"');
    expect(src).toContain(
      "image={vaga.ogImageUrl || vaga.empresaLogoUrl || undefined}",
    );
    expect(src).toContain(
      'noIndex={!isVagaActive(vaga) || !isLaunchSurfaceEnabled("jobs")}',
    );
  });

  it("LocalBusiness: openingHours Mo/Tu validado, geo com faixa, @id sempre", () => {
    const src = read("src/core/business/components/seo/BusinessSEO.tsx");
    expect(src).toContain('return "Mo";');
    expect(src).toContain('return "Su";');
    expect(src).not.toContain('return "Monday";');
    expect(src).toContain("validTime.test(schedule.open)");
    expect(src).toContain("Math.abs(latitude) <= 90");
    expect(src).toContain("Math.abs(longitude) <= 180");
    expect(src).toContain('"@id": absoluteUrl,');
    expect(src).toContain("isAbsoluteUrl(website)");
  });

  it("gastronomia detalhe: og/twitter próprios, robots pausado, JSON-LD seguro", () => {
    const src = read(
      "src/modules/business/gastronomy/pages/GastronomyDetailSeo.tsx",
    );
    expect(src).toContain('<meta property="og:image" content={ogImage} />');
    expect(src).toContain('<meta property="og:url" content={canonicalHref} />');
    expect(src).toContain('name="twitter:card"');
    expect(src).toContain('buildPublicAbsoluteUrl("/og-image.png")');
    // Onda 13 convergiu o robots pro helper unico moduleSeoRobots
    // (mesmo gate lifecycle); onda 17 atualiza o assert defasado.
    expect(src).toContain('moduleSeoRobots(\n    "gastronomy",');
    expect(src).not.toContain("window.location.href");
    expect(src).toContain("ratingValue >= 1");
    expect(src).toContain("item.base_price >= 0");
  });

  it("mobilidade: sem detalhe de entidade, lista territorial com og completo", () => {
    const meta = read("src/core/routing/seo/buildTerritorialMetadata.ts");
    expect(meta).toContain("mobilidade: {");
    expect(meta).toContain("label: 'Mobilidade'");
    const territorial = read("src/core/routing/seo/TerritorialSEO.tsx");
    expect(territorial).toContain('property="og:image"');
    expect(territorial).toContain('name="twitter:image"');
  });
});
