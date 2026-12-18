import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Onda 281 (resíduo onda 280): `useClassificados` capturava o erro do
// backend e devolvia [] — "Anúncios Relacionados" sumia em silêncio,
// indistinguível de vazio real. Contrato novo: erro propaga para
// query.error; vazio só quando o backend responde vazio.

const store = vi.hoisted(() => ({
  getAll: vi.fn(),
  territory: { territoryFilter: { scope: "none" } },
}));

vi.mock("@/core/classifieds/services", () => ({
  ClassifiedsService: { queries: { getAllClassifieds: store.getAll } },
  mapToClassificadoList: (rows: unknown[]) => rows,
}));

vi.mock("@/core/location/hooks/useModuleTerritoryFilter", () => ({
  useModuleTerritoryFilter: () => store.territory,
}));

vi.mock("@/core/location/hooks/useTerritoryFilter", () => ({
  isTerritoryFilterReady: () => false,
  territoryFilterKey: () => "none",
}));

import { useClassificados } from "../useClassificados";

const MOVEIS_FILTER = { category: "moveis" };

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

describe("useClassificados — erro honesto (onda 281)", () => {

  it("erro do backend vira query.error, não [] silencioso", async () => {
    store.getAll.mockImplementation(() => {
      throw new Error("backend down");
    });
    function Probe() {
      const { error, classificados } = useClassificados({
        filters: MOVEIS_FILTER,
      });
      if (error) return <p>erro: {(error as Error).message}</p>;
      return <p>ads: {classificados.length}</p>;
    }
    const Wrapper = makeWrapper();
    render(
      <Wrapper>
        <Probe />
      </Wrapper>,
    );
    expect(await screen.findByText("erro: backend down")).toBeTruthy();
  });

  it("vazio real continua vazio, sem erro", async () => {
    store.getAll.mockResolvedValue([]);
    const { result } = renderHook(() => useClassificados(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.classificados).toEqual([]);
  });

  it("sucesso devolve os anúncios filtrados por categoria", async () => {
    store.getAll.mockResolvedValue([
      { id: "1", category: "moveis", status: "active" },
      { id: "2", category: "veiculos", status: "active" },
    ]);
    const { result } = renderHook(
      () => useClassificados({ filters: MOVEIS_FILTER }),
      { wrapper: makeWrapper() },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.classificados.map((ad) => ad.id)).toEqual(["1"]);
  });
});
