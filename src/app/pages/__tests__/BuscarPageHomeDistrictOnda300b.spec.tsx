import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BuscarPage from "../BuscarPage";

const state = vi.hoisted(() => ({
  searchMock: vi.fn(() => Promise.resolve()),
  userLoading: false,
  homeDistrict: null as { id: string; name: string; path: string } | null,
  displayLabel: "Complexo do Nordeste de Amaralina",
  centerCoords: null as { latitude: number; longitude: number } | null,
}));

vi.mock("@/shared/components/seo/SEO", () => ({ SEO: () => null }));

vi.mock("@/core/ai", async () => {
  const actual = await vi.importActual<typeof import("@/core/ai")>("@/core/ai");
  return {
    ...actual,
    AISearchResults: ({ error }: { error?: string | null }) => (
      <div data-testid="ai-results">{error ?? "results"}</div>
    ),
    useAISearch: () => ({
      result: null,
      loading: false,
      error: null,
      search: state.searchMock,
    }),
  };
});

vi.mock("@/core/location/hooks/useModuleTerritoryFilter", () => ({
  useModuleTerritoryFilter: () => ({
    resolvedLocationIds: ["loc-nordeste", "loc-amaralina"],
    territoryFilter: {
      scope: "group",
      location_ids: ["loc-nordeste", "loc-amaralina"],
    },
    source: "url",
    displayLabel: state.displayLabel,
    location: null,
    centerCoords: state.centerCoords,
    isLoading: false,
  }),
}));

vi.mock("@/core/location/hooks/useUserTerritory", () => ({
  useUserTerritory: () => ({
    homeDistrict: state.homeDistrict,
    homeCity: null,
    hasHome: Boolean(state.homeDistrict),
    loading: state.userLoading,
  }),
}));

vi.mock("@/core/routing/hooks/useResolveTerritoryFromUrl", () => ({
  TERRITORY_RESOLVE_STATUS: {
    IDLE: "idle",
    LOADING: "loading",
    RESOLVED_LOCATION: "resolved_location",
    RESOLVED_GROUP: "resolved_group",
    NOT_FOUND: "not_found",
    INACTIVE: "inactive",
    RESTRICTED: "restricted",
    ERROR: "error",
  },
  useResolveTerritoryFromUrl: () => ({
    status: "resolved_group",
    resolved: { kind: "group", group: { id: "g", name: "x", slug: "x", members: [] } },
    error: null,
  }),
}));

function page(path: string) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/:state/:city/:territorySlug/busca" element={<BuscarPage />} />
      </Routes>
    </MemoryRouter>
  );
}

const PATH = "/ba/salvador/complexo/busca";

describe("BuscarPage — bairro cadastrado ainda carregando (onda 300B)", () => {
  beforeEach(() => {
    state.searchMock.mockClear();
    state.userLoading = false;
    state.homeDistrict = null;
    state.displayLabel = "Complexo do Nordeste de Amaralina";
    state.centerCoords = null;
  });

  it("auto-busca 'meu bairro' espera o bairro resolver e busca nele, sem erro preso", async () => {
    state.userLoading = true;
    const { rerender } = render(page(`${PATH}?q=pizza%20no%20meu%20bairro`));

    // Enquanto carrega: nem busca no território errado, nem afirma falta de residência.
    expect(state.searchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("ai-results")).toHaveTextContent("results");

    state.userLoading = false;
    state.homeDistrict = { id: "loc-pituba", name: "Pituba", path: "/ba/salvador/pituba" };
    rerender(page(`${PATH}?q=pizza%20no%20meu%20bairro`));

    await waitFor(() => expect(state.searchMock).toHaveBeenCalledTimes(1));
    expect(state.searchMock).toHaveBeenCalledWith(
      "pizza no meu bairro",
      expect.objectContaining({
        locationId: "loc-pituba",
        territoryFilter: { scope: "location", location_id: "loc-pituba" },
        territoryLabel: "Pituba",
      }),
    );
    expect(screen.getByText("Procurando em: Pituba")).toBeInTheDocument();
  });

  it("busca manual 'meu bairro' durante o carregamento é erro transitório honesto", async () => {
    state.userLoading = true;
    render(page(PATH));

    fireEvent.change(screen.getByLabelText("Busca inteligente"), {
      target: { value: "pizza no meu bairro" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));

    await waitFor(() =>
      expect(screen.getByTestId("ai-results")).toHaveTextContent(/carregando seu bairro/i),
    );
    expect(screen.getByTestId("ai-results")).not.toHaveTextContent(/Atualize sua residência/i);
    expect(state.searchMock).not.toHaveBeenCalled();
  });

  it("sem bairro após carregar, mantém o erro de residência (fail-closed)", async () => {
    render(page(`${PATH}?q=pizza%20no%20meu%20bairro`));

    await waitFor(() =>
      expect(screen.getByTestId("ai-results")).toHaveTextContent(/Atualize sua residência/i),
    );
    expect(state.searchMock).not.toHaveBeenCalled();
  });

  it("rótulo exibido é o território da busca aplicada, não muda com o label do módulo", async () => {
    state.homeDistrict = { id: "loc-pituba", name: "Pituba", path: "/ba/salvador/pituba" };
    const { rerender } = render(page(PATH));

    fireEvent.change(screen.getByLabelText("Busca inteligente"), {
      target: { value: "pizza no meu bairro" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await waitFor(() => expect(screen.getByText("Procurando em: Pituba")).toBeInTheDocument());

    state.displayLabel = "Outro Território";
    rerender(page(PATH));
    expect(screen.getByText("Procurando em: Pituba")).toBeInTheDocument();
  });

  it("coordenadas que chegam depois disparam nova auto-busca espacial", async () => {
    const { rerender } = render(page(`${PATH}?q=pizzaria`));
    await waitFor(() => expect(state.searchMock).toHaveBeenCalledTimes(1));
    expect(state.searchMock).toHaveBeenLastCalledWith(
      "pizzaria",
      expect.objectContaining({ coordinates: null }),
    );

    state.centerCoords = { latitude: -13.009, longitude: -38.457 };
    rerender(page(`${PATH}?q=pizzaria`));

    await waitFor(() => expect(state.searchMock).toHaveBeenCalledTimes(2));
    expect(state.searchMock).toHaveBeenLastCalledWith(
      "pizzaria",
      expect.objectContaining({
        coordinates: { latitude: -13.009, longitude: -38.457 },
      }),
    );
  });
});
