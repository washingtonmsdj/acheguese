import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminTerritoryStatsSection } from "../AdminTerritoryStatsSection";
import { AdminTerritoryFiltersSection } from "../AdminTerritoryFiltersSection";

describe("AdminTerritory ocultos do seletor (onda 343A)", () => {
  it("card de ocultos deriva a contagem e ativa o filtro active=false", () => {
    const onFilterChange = vi.fn();
    render(
      <AdminTerritoryStatsSection
        stats={{ activeCount: 7, locationsCount: 10, groupsCount: 2 }}
        filterState={{ active: null, type: "all" }}
        onFilterChange={onFilterChange}
      />,
    );

    const card = screen.getByRole("button", { name: /Ocultos do Seletor/ });
    expect(card.textContent).toContain("5");
    fireEvent.click(card);
    expect(onFilterChange).toHaveBeenCalledWith({ active: false, type: "all" });
  });

  it("com filtro de ocultos ativo, clicar de novo limpa o filtro", () => {
    const onFilterChange = vi.fn();
    render(
      <AdminTerritoryStatsSection
        stats={{ activeCount: 7, locationsCount: 10, groupsCount: 2 }}
        filterState={{ active: false, type: "all" }}
        onFilterChange={onFilterChange}
      />,
    );

    const card = screen.getByRole("button", { name: /Ocultos do Seletor/ });
    expect(card.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(card);
    expect(onFilterChange).toHaveBeenCalledWith({ active: null, type: "all" });
  });

  it("estatística inconsistente não inventa ocultos: mostra — e desabilita", () => {
    const onFilterChange = vi.fn();
    render(
      <AdminTerritoryStatsSection
        stats={{ activeCount: 99, locationsCount: 10, groupsCount: 2 }}
        filterState={{ active: null, type: "all" }}
        onFilterChange={onFilterChange}
      />,
    );

    const card = screen.getByRole("button", { name: /Ocultos do Seletor/ });
    expect(card.textContent).toContain("—");
    expect((card as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(card);
    expect(onFilterChange).not.toHaveBeenCalled();
  });

  it("filtro de ocultos ganha badge e limpar também limpa a busca", () => {
    const onClearFilters = vi.fn();
    const onSearchChange = vi.fn();
    render(
      <AdminTerritoryFiltersSection
        searchQuery="itapuã"
        onSearchChange={onSearchChange}
        filterState={{ active: false, type: "all" }}
        onClearFilters={onClearFilters}
      />,
    );

    const clear = screen.getByRole("button", { name: /Limpar filtro/ });
    expect(clear.textContent).toContain("Ocultos");
    expect(clear.textContent).toContain("Busca");
    fireEvent.click(clear);
    expect(onClearFilters).toHaveBeenCalledTimes(1);
    expect(onSearchChange).toHaveBeenCalledWith("");
  });

  it("só busca já oferece limpar (busca não fica filtrando escondida)", () => {
    const onClearFilters = vi.fn();
    const onSearchChange = vi.fn();
    render(
      <AdminTerritoryFiltersSection
        searchQuery="barra"
        onSearchChange={onSearchChange}
        filterState={{ active: null, type: "all" }}
        onClearFilters={onClearFilters}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Limpar filtro/ }));
    expect(onSearchChange).toHaveBeenCalledWith("");
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it("sem filtro nem busca, não há botão de limpar", () => {
    render(
      <AdminTerritoryFiltersSection
        searchQuery=""
        onSearchChange={vi.fn()}
        filterState={{ active: null, type: "all" }}
        onClearFilters={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Limpar filtro/ })).toBeNull();
  });
});
