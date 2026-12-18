import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BUSINESS_SORT_OPTIONS,
  isBusinessSortOption,
} from "./businessSortOptions";

describe("ordenação da listagem pública de empresas (onda 325A)", () => {
  it("não oferece 'Mais próximas' sem distância provada por empresa", () => {
    expect(BUSINESS_SORT_OPTIONS.map((option) => option.value)).toEqual([
      "relevance",
      "recommendations",
      "rating",
      "recent",
    ]);
    expect(
      BUSINESS_SORT_OPTIONS.some((option) => /próxim/i.test(option.label)),
    ).toBe(false);
  });

  it("guard rejeita 'distance' e valor desconhecido (fail-closed)", () => {
    expect(isBusinessSortOption("distance")).toBe(false);
    expect(isBusinessSortOption("lixo")).toBe(false);
    expect(isBusinessSortOption("rating")).toBe(true);
  });

  it("as três superfícies consomem a fonte única, sem lista própria", () => {
    const surfaces = [
      "src/app/features/business-landing/pages/TerritoryBusinessDirectory.tsx",
      "src/app/features/business-landing/sections/EmpresasFiltrosSection.tsx",
      "src/app/pages/EmpresasLandingPage.tsx",
    ];
    for (const surface of surfaces) {
      const source = readFileSync(surface, "utf8");
      expect(source).toContain("BUSINESS_SORT_OPTIONS");
      expect(source).not.toContain("Mais próximas");
      expect(source).not.toContain('"distance"');
    }
  });
});
