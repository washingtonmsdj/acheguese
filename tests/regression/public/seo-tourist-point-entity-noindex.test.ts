import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { moduleSeoRobots } from "@/core/routing/seo/territorialSeoPolicy";

const read = (p: string) => readFileSync(p, "utf8");

// Detalhe de ponto turístico: o robots lia só o gate do módulo
// (moduleSeoRobots('touristPoints')), sem o veredito da entidade. A query
// pública filtra status='published', mas a meta não pode depender disso:
// ao ativar o módulo, um ponto draft/archived alcançável (cache, preview,
// troca de fonte) sairia indexável. Mesmo padrão do evento
// finalizado/cancelado — entidade não-publicada vence o módulo ativo.
describe("SEO detalhe ponto turístico — entidade não-publicada noindex", () => {
  const page = read("src/modules/guide/pages/TouristPointDetailPage.tsx");

  it("robots soma módulo + entidade fail-closed", () => {
    expect(page).toContain("const touristPointSeoRobots = moduleSeoRobots(");
    expect(page).toContain("'touristPoints',");
    expect(page).toContain("displayPoint.status !== 'published'");
    expect(page).toContain(
      '<meta name="robots" content={touristPointSeoRobots} />',
    );
    // A chamada pelada (só módulo) não volta pro detalhe.
    expect(page).not.toContain("moduleSeoRobots('touristPoints')");
  });

  it("JSON-LD usa o mesmo veredito fail-closed do robots", () => {
    expect(page).toContain("if (point.status !== 'published') return undefined;");
    // Status ausente não vira "publicado" pro schema.
    expect(page).not.toContain("point.status && point.status !== 'published'");
  });

  it("entidade noindex vence módulo ativo; publicado indexa", () => {
    // 'business' é módulo ativo hoje: prova a semântica do segundo
    // argumento que o detalhe passa, sem depender do lifecycle do guia.
    expect(moduleSeoRobots("business", true)).toBe("noindex, follow");
    expect(moduleSeoRobots("business", false)).toContain("index, follow");
    // Módulo do guia pausado: noindex nos dois vereditos de entidade.
    expect(moduleSeoRobots("touristPoints", true)).toBe("noindex, follow");
    expect(moduleSeoRobots("touristPoints", false)).toBe("noindex, follow");
  });
});
