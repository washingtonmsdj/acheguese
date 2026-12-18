import { describe, expect, it } from "vitest";
import { resolveCategoryResultsDisplay } from "./categoryResultsDisplay";

const base = {
  isLoading: false,
  isError: false,
  filteredCount: 12,
  hasNextPage: false as boolean | undefined,
  hasActiveFilters: false,
};

describe("resolveCategoryResultsDisplay (onda329a)", () => {
  it("leitura completa prova o total e o fim da lista", () => {
    const display = resolveCategoryResultsDisplay(base);
    expect(display.countLabel).toBe("12 resultados");
    expect(display.emptyKind).toBe("none");
    expect(display.endLabelKind).toBe("all");
  });

  it("página parcial não é total: N+ até aqui, sem fim de lista", () => {
    const display = resolveCategoryResultsDisplay({ ...base, hasNextPage: true });
    expect(display.countLabel).toBe("12+ resultados até aqui");
    expect(display.endLabelKind).toBe("none");
  });

  it("vazio parcial não afirma ausência: pode haver match na próxima página", () => {
    const display = resolveCategoryResultsDisplay({
      ...base,
      filteredCount: 0,
      hasNextPage: true,
      hasActiveFilters: true,
    });
    expect(display.countLabel).toBe("Nenhum resultado até aqui com os filtros aplicados");
    expect(display.emptyKind).toBe("partial");
  });

  it("vazio só é ausência provada sem próxima página", () => {
    const display = resolveCategoryResultsDisplay({ ...base, filteredCount: 0 });
    expect(display.countLabel).toBe("0 resultados");
    expect(display.emptyKind).toBe("proven");
  });

  it("erro não é zero e desconhecido não é vazio", () => {
    const error = resolveCategoryResultsDisplay({
      ...base,
      filteredCount: 0,
      isError: true,
      hasNextPage: undefined,
    });
    expect(error.countLabel).toBe("Resultados indisponíveis");
    expect(error.emptyKind).toBe("none");

    const unknown = resolveCategoryResultsDisplay({
      ...base,
      filteredCount: 0,
      hasNextPage: undefined,
    });
    expect(unknown.countLabel).toBe("Carregando...");
    expect(unknown.emptyKind).toBe("none");
    expect(unknown.isUnknown).toBe(true);
  });

  it("com busca/filtro, fim é dos resultados filtrados, não de todas as empresas", () => {
    const display = resolveCategoryResultsDisplay({
      ...base,
      filteredCount: 1,
      hasActiveFilters: true,
    });
    expect(display.countLabel).toBe("1 resultado com os filtros aplicados");
    expect(display.endLabelKind).toBe("filtered");
  });
});
