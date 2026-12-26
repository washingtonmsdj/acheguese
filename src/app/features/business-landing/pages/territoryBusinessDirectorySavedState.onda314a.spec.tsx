import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { Business } from "../sections/types";
import { TerritoryBusinessDirectory } from "./TerritoryBusinessDirectory";

beforeAll(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

function business(overrides: Partial<Business>): Business {
  return {
    id: "b1",
    name: "Padaria Central",
    category: "Padaria",
    rating: 0,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "",
    tags: [],
    premium: false,
    isOpen: false,
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
    ...overrides,
  };
}

function renderDirectory(
  businesses: Business[],
  savedStateFor: () => boolean | null,
  paging: { hasNextPage?: boolean; isLoadingMore?: boolean; onLoadMore?: () => void } = {},
) {
  return render(
    <MemoryRouter>
      <TerritoryBusinessDirectory
        businesses={businesses}
        categories={[]}
        quickFilters={[]}
        activeCategory="all"
        activeFilters={[]}
        searchQuery=""
        sortBy="relevance"
        savedStateFor={savedStateFor}
        isLoading={false}
        isError={false}
        hasNextPage={paging.hasNextPage}
        isLoadingMore={paging.isLoadingMore ?? false}
        onLoadMore={paging.onLoadMore ?? vi.fn()}
        guideHref="/comercio"
        createHref="/empresas/cadastrar"
        mapHref="/mapa"
        onSearchChange={vi.fn()}
        onSelectCategory={vi.fn()}
        onToggleFilter={vi.fn()}
        onSortChange={vi.fn()}
        onOpenBusiness={vi.fn()}
        onToggleSave={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe("diretório público: favorito tri-estado (onda 314A)", () => {
  it("desconhecido não afirma 'Salvar' nem aria-pressed=false", () => {
    renderDirectory([business({ business_data_id: "bd1" })], () => null);
    expect(screen.queryByRole("button", { name: "Salvar Padaria Central" })).toBeNull();
    const button = screen.getByRole("button", { name: /indisponível no momento/i });
    expect(button.getAttribute("aria-pressed")).toBeNull();
  });

  it("sem business_data_id não oferece salvar (não alterna pelo id errado)", () => {
    renderDirectory([business({ business_data_id: undefined })], () => false);
    expect(screen.queryByRole("button", { name: /salvar|salvos|indisponível/i })).toBeNull();
  });
});

describe("diretório público: próxima página", () => {
  it("oferece ver mais só quando há mais, mesmo sem nada visível no filtro atual", () => {
    const onLoadMore = vi.fn();
    const { unmount } = renderDirectory([], () => false, { hasNextPage: true, onLoadMore });
    fireEvent.click(screen.getByRole("button", { name: "Ver mais empresas" }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    unmount();

    renderDirectory([business({})], () => false, { hasNextPage: false });
    expect(screen.queryByRole("button", { name: "Ver mais empresas" })).toBeNull();
  });

  it("não deixa pedir a mesma página duas vezes", () => {
    renderDirectory([business({})], () => false, { hasNextPage: true, isLoadingMore: true });
    expect(screen.getByRole("button", { name: "Carregando…" })).toBeDisabled();
  });
});
