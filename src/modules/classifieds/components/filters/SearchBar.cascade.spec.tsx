import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const cascadeMock = vi.fn();

vi.mock("@/core/location/hooks/useLocationCascade", () => ({
  useLocationCascade: (...args: unknown[]) => cascadeMock(...args),
}));

import { SearchBar } from "./SearchBar";
import type { ClassifiedsFilters } from "../../sections/types";

const filters: ClassifiedsFilters = {
  search: "",
  category: null,
  sort: "recente",
  priceMin: "",
  priceMax: "",
  condition: "todos",
  hasPhoto: false,
  onlyDonations: false,
  stateSlug: "ba",
  citySlug: "salvador",
  locationSlug: "pituba",
};

function baseCascade(overrides: Record<string, unknown> = {}) {
  return {
    states: [],
    cities: [],
    neighborhoods: [],
    loadingStates: false,
    loadingCities: false,
    loadingNeighborhoods: false,
    statesError: null,
    citiesError: null,
    neighborhoodsError: null,
    retryStates: vi.fn(),
    retryCities: vi.fn(),
    retryNeighborhoods: vi.fn(),
    ...overrides,
  };
}

function renderSearchBar() {
  return render(
    <SearchBar
      filters={filters}
      onSearchChange={vi.fn()}
      onSortChange={vi.fn()}
      onPriceMinChange={vi.fn()}
      onPriceMaxChange={vi.fn()}
      onConditionChange={vi.fn()}
      onHasPhotoChange={vi.fn()}
      onOnlyDonationsChange={vi.fn()}
      onStateSlugChange={vi.fn()}
      onCitySlugChange={vi.fn()}
      onLocationSlugChange={vi.fn()}
      onClearFilters={vi.fn()}
    />,
  );
}

beforeEach(() => {
  cascadeMock.mockReset();
});

describe("SearchBar - cascata territorial honesta (onda 285B)", () => {
  it("erro por nivel mostra alerta com retry de cada nivel e nao finge territorio automatico", () => {
    const retryStates = vi.fn();
    const retryCities = vi.fn();
    const retryNeighborhoods = vi.fn();
    cascadeMock.mockReturnValue(
      baseCascade({
        statesError: "Não foi possível carregar os estados.",
        citiesError: "Não foi possível carregar as cidades deste estado.",
        neighborhoodsError: "Não foi possível carregar os bairros desta cidade.",
        retryStates,
        retryCities,
        retryNeighborhoods,
      }),
    );

    renderSearchBar();

    // Filtro manual existe: resumo nao pode afirmar "automatico".
    expect(screen.queryByText(/Perto de você \(automático\)/)).not.toBeInTheDocument();
    expect(screen.getByText("Território selecionado")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Alterar local/ }));

    // card (primeiro erro) + nivel Estado no dialogo
expect(screen.getAllByText(/Não foi possível carregar os estados\./)).toHaveLength(2);
    expect(
      screen.getByText(/Não foi possível carregar as cidades deste estado\./),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Não foi possível carregar os bairros desta cidade\./),
    ).toBeInTheDocument();

    const retryButtons = screen.getAllByRole("button", { name: "Tentar novamente" });
    // 1 no card (primeiro erro) + 1 por nivel no dialogo.
    expect(retryButtons.length).toBeGreaterThanOrEqual(3);
    retryButtons.forEach((button) => fireEvent.click(button));
    expect(retryStates).toHaveBeenCalled();
    expect(retryCities).toHaveBeenCalledTimes(1);
    expect(retryNeighborhoods).toHaveBeenCalledTimes(1);
  });

  it("falha ao reler estados nao limpa o estado/cidade ja resolvidos", () => {
    cascadeMock.mockReturnValue(
      baseCascade({
        states: [
          { id: "ba-id", name: "Bahia", slug: "ba", geographic_path: "/br/ba", type: "state" },
        ],
        cities: [
          {
            id: "ssa-id",
            name: "Salvador",
            slug: "salvador",
            geographic_path: "/br/ba/salvador",
            type: "city",
          },
        ],
      }),
    );
    const { rerender } = renderSearchBar();
    expect(cascadeMock).toHaveBeenLastCalledWith("ba-id", "ssa-id");

    // Releitura falha: listas vazias + erro. Desconhecido != ausente.
    cascadeMock.mockReturnValue(
      baseCascade({
        statesError: "Não foi possível carregar os estados.",
        citiesError: "Não foi possível carregar as cidades deste estado.",
      }),
    );
    rerender(
      <SearchBar
        filters={filters}
        onSearchChange={vi.fn()}
        onSortChange={vi.fn()}
        onPriceMinChange={vi.fn()}
        onPriceMaxChange={vi.fn()}
        onConditionChange={vi.fn()}
        onHasPhotoChange={vi.fn()}
        onOnlyDonationsChange={vi.fn()}
        onStateSlugChange={vi.fn()}
        onCitySlugChange={vi.fn()}
        onLocationSlugChange={vi.fn()}
        onClearFilters={vi.fn()}
      />,
    );

    expect(cascadeMock).toHaveBeenLastCalledWith("ba-id", "ssa-id");
  });

  it("listas vazias legitimas nao mostram alerta", () => {
    cascadeMock.mockReturnValue(baseCascade());
    renderSearchBar();
    fireEvent.click(screen.getByRole("button", { name: /Alterar local/ }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
