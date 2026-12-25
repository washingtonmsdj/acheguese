import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CLASSIFIED_CONDITIONS,
  classifiedConditionLabel,
  matchesClassifiedConditionFilter,
  normalizeClassifiedCondition,
} from "@/core/classifieds/constants/conditions";
import {
  applyAdFilters,
  type AdFilters,
} from "@/modules/classifieds/components/profile/VendedorAdFilters";

const read = (path: string) => readFileSync(path, "utf8");

describe("onda296b condição: vocabulário único, sem 'Usado' inventado", () => {
  it("SSOT é o vocabulário gravado pela criação", () => {
    expect(CLASSIFIED_CONDITIONS.map((c) => c.id)).toEqual([
      "novo",
      "seminovo",
      "usado",
    ]);
  });

  it("normaliza caixa/espaço só dentro do vocabulário conhecido", () => {
    expect(normalizeClassifiedCondition(" Novo ")).toBe("novo");
    expect(normalizeClassifiedCondition("SEMINOVO")).toBe("seminovo");
    expect(normalizeClassifiedCondition("like_new")).toBeNull();
    expect(normalizeClassifiedCondition("Excelente estado")).toBeNull();
    expect(normalizeClassifiedCondition("")).toBeNull();
    expect(normalizeClassifiedCondition(null)).toBeNull();
  });

  it("rótulo: conhecido canônico, texto livre como declarado, vazio é null", () => {
    expect(classifiedConditionLabel("usado")).toBe("Usado");
    expect(classifiedConditionLabel(" Novo")).toBe("Novo");
    // Edição grava texto livre: exibir o que o vendedor declarou,
    // nunca rebaixar para "Usado".
    expect(classifiedConditionLabel("Excelente estado")).toBe(
      "Excelente estado",
    );
    expect(classifiedConditionLabel("recondicionado")).toBe("recondicionado");
    expect(classifiedConditionLabel("")).toBeNull();
    expect(classifiedConditionLabel("   ")).toBeNull();
    expect(classifiedConditionLabel(undefined)).toBeNull();
  });

  it("filtro casa os dois lados normalizados; desconhecido não casa", () => {
    expect(matchesClassifiedConditionFilter("novo", "todos")).toBe(true);
    expect(matchesClassifiedConditionFilter("", "todos")).toBe(true);
    // Regressão: ids capitalizados do filtro do vendedor nunca casavam
    // com o dado minúsculo e a lista saía sempre vazia.
    expect(matchesClassifiedConditionFilter("novo", "Novo")).toBe(true);
    expect(matchesClassifiedConditionFilter("Seminovo ", "seminovo")).toBe(
      true,
    );
    expect(matchesClassifiedConditionFilter("usado", "novo")).toBe(false);
    expect(matchesClassifiedConditionFilter("Excelente", "usado")).toBe(false);
    expect(matchesClassifiedConditionFilter("", "usado")).toBe(false);
    expect(matchesClassifiedConditionFilter("novo", "desconhecido")).toBe(
      false,
    );
  });

  it("applyAdFilters: condição filtra de verdade e sob consulta vai por último", () => {
    const ads = [
      { id: "1", title: "A", photos: [], category: "moveis", condition: "novo", price: 300, created_at: "2026-12-01" },
      { id: "2", title: "B", photos: [], category: "moveis", condition: "usado", price: null, created_at: "2026-12-02" },
      { id: "3", title: "C", photos: [], category: "moveis", condition: "usado", price: 100, created_at: "2026-12-03" },
    ];
    const base: AdFilters = {
      category: "todos",
      condition: "todos",
      priceRange: null,
      sortBy: "recent",
    };
    expect(
      applyAdFilters(ads, { ...base, condition: "usado" }).map((a) => a.id),
    ).toEqual(["3", "2"]);
    expect(
      applyAdFilters(ads, { ...base, condition: "novo" }).map((a) => a.id),
    ).toEqual(["1"]);
    // Sob consulta não é o mais caro nem o mais barato.
    expect(
      applyAdFilters(ads, { ...base, sortBy: "price_desc" }).map((a) => a.id),
    ).toEqual(["1", "3", "2"]);
    expect(
      applyAdFilters(ads, { ...base, sortBy: "price_asc" }).map((a) => a.id),
    ).toEqual(["3", "1", "2"]);
  });

  it("fiação: nenhum display rebaixa desconhecido para 'Usado'", () => {
    const surfaces = [
      "src/modules/classifieds/components/cards/ClassifiedCard.tsx",
      "src/modules/classifieds/components/create/PreviewStep.tsx",
      "src/modules/classifieds/pages/ClassificadoDetailPage.tsx",
      "src/modules/classifieds/pages/ClassificadoDetailPageSections.tsx",
      "src/modules/classifieds/components/profile/VendedorAdFilters.tsx",
      "src/modules/classifieds/sections/types.ts",
      "src/modules/classifieds/pages/NovoClassificadoPageSections.tsx",
    ];
    for (const path of surfaces) {
      const source = read(path);
      expect(source, path).toContain("classifieds/constants/conditions");
      expect(source, path).not.toContain(': "Usado"');
      expect(source, path).not.toContain('id: "Novo"');
    }
    const detail = read(
      "src/modules/classifieds/pages/ClassificadoDetailPage.tsx",
    );
    // SEO só declara itemCondition do vocabulário conhecido.
    expect(detail).toContain("conditionId === \"novo\"");
    expect(detail).not.toContain("classificado.condition\n                      ? { itemCondition");
    const sellerFilters = read(
      "src/modules/classifieds/components/profile/VendedorAdFilters.tsx",
    );
    expect(sellerFilters).not.toContain("'relevant'");
  });
});
