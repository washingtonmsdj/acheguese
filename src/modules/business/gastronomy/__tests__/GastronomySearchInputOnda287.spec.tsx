import { act, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useGastronomyFilters } from "../pages/landing/hooks/useGastronomyFilters";

function renderFilters(initialEntry: string) {
  return renderHook(() => useGastronomyFilters(), {
    wrapper: ({ children }) => (
      <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
    ),
  });
}

describe("busca da vitrine gastronomia (onda 287A)", () => {
  it("espaco apos a palavra fica no input e nao entra no termo efetivo", () => {
    const { result } = renderFilters("/gastronomia?q=pizza%20");

    // Input controlado pelo valor bruto: sem isso o espaco e comido
    // pelo trim e "pizza hut" vira "pizzahut" ao digitar.
    expect(result.current.searchInputValue).toBe("pizza ");
    expect(result.current.searchQuery).toBe("pizza");
    expect(result.current.hasActiveFilters).toBe(true);
  });

  it("digitar a segunda palavra preserva o espaco entre termos", () => {
    const { result } = renderFilters("/gastronomia");

    act(() => result.current.setSearchQuery("pizza "));
    expect(result.current.searchInputValue).toBe("pizza ");
    expect(result.current.searchQuery).toBe("pizza");

    act(() => result.current.setSearchQuery("pizza h"));
    expect(result.current.searchInputValue).toBe("pizza h");
    expect(result.current.searchQuery).toBe("pizza h");
  });

  it("termo efetivo normaliza espacos repetidos para casar o ilike", () => {
    const { result } = renderFilters(
      "/gastronomia?q=%20%20pizza%20%20%20hut%20%20",
    );

    expect(result.current.searchInputValue).toBe("  pizza   hut  ");
    expect(result.current.searchQuery).toBe("pizza hut");
  });

  it("so espacos nao e filtro ativo nem busca", () => {
    const { result } = renderFilters("/gastronomia?q=%20%20%20");

    expect(result.current.searchInputValue).toBe("   ");
    expect(result.current.searchQuery).toBe("");
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it("limpar filtros apaga o termo bruto e o efetivo", () => {
    const { result } = renderFilters("/gastronomia?q=pizza%20hut");

    act(() => result.current.handleCuisineFilter("pizzaria"));
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => result.current.clearFilters());
    expect(result.current.searchInputValue).toBe("");
    expect(result.current.searchQuery).toBe("");
    expect(result.current.hasActiveFilters).toBe(false);
  });
});
