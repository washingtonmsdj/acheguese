import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const cascadeMock = vi.fn();
const findByIdMock = vi.fn();
const findAncestorsMock = vi.fn();

vi.mock("@/core/location/hooks/useLocationCascade", () => ({
  useLocationCascade: (...args: unknown[]) => cascadeMock(...args),
}));

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({
    findById: findByIdMock,
    findAncestors: findAncestorsMock,
  }),
}));

import { TerritorialSelector } from "./TerritorialSelector";

function baseCascade(overrides: Record<string, unknown> = {}) {
  return {
    states: [{ id: "ba", name: "Bahia", slug: "ba", geographic_path: "/br/ba", type: "state" }],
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

beforeEach(() => {
  cascadeMock.mockReset();
  findByIdMock.mockReset();
  findAncestorsMock.mockReset();
});

describe("TerritorialSelector - erro nao vira nao-encontrado (onda 283B)", () => {
  it("erro de bairros mostra alerta com retry, sem afirmar que nao ha bairro", () => {
    const retryNeighborhoods = vi.fn();
    cascadeMock.mockReturnValue(
      baseCascade({
        neighborhoodsError: "Não foi possível carregar os bairros desta cidade.",
        retryNeighborhoods,
      }),
    );
    // selectedCityId interno comeca null; o alerta de erro independe dele,
    // mas a mensagem de nao-encontrado exige cidade selecionada.
    render(<TerritorialSelector onLocationChange={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os bairros desta cidade.",
    );
    expect(
      screen.queryByText(/Nenhum bairro ou distrito ativo encontrado/),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(retryNeighborhoods).toHaveBeenCalledTimes(1);
  });

  it("falha ao resolver localizacao salva mostra erro com retry em vez de seletor vazio silencioso", async () => {
    cascadeMock.mockReturnValue(baseCascade());
    findByIdMock.mockRejectedValue(new Error("network"));
    findAncestorsMock.mockRejectedValue(new Error("network"));

    render(
      <TerritorialSelector initialLocationId="loc-1" onLocationChange={vi.fn()} />,
    );

    await waitFor(
      () =>
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Não foi possível carregar a localização salva.",
        ),
      { timeout: 5000 },
    );
    expect(
      screen.getByRole("button", { name: "Tentar novamente" }),
    ).toBeInTheDocument();
  });

  it("localizacao salva resolvida nao trava em estado de resolucao", async () => {
    cascadeMock.mockReturnValue(
      baseCascade({
        cities: [
          { id: "ssa", name: "Salvador", slug: "salvador", geographic_path: "/br/ba/salvador", type: "city" },
        ],
        neighborhoods: [
          { id: "pituba", name: "Pituba", slug: "pituba", geographic_path: "/br/ba/salvador/pituba", type: "neighborhood" },
        ],
      }),
    );
    findByIdMock.mockResolvedValue({ id: "pituba", type: "neighborhood", name: "Pituba" });
    findAncestorsMock.mockResolvedValue([
      { id: "ba", type: "state", name: "Bahia" },
      { id: "ssa", type: "city", name: "Salvador" },
      { id: "pituba", type: "neighborhood", name: "Pituba" },
    ]);
    const onLocationChange = vi.fn();

    render(
      <TerritorialSelector initialLocationId="pituba" onLocationChange={onLocationChange} />,
    );

    await waitFor(
      () =>
        expect(onLocationChange).toHaveBeenCalledWith(
          "pituba",
          expect.objectContaining({ neighborhoodName: "Pituba" }),
        ),
      { timeout: 5000 },
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
