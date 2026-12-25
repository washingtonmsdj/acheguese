import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getBusinessesList = vi.fn();

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesList: (...args: unknown[]) => getBusinessesList(...args),
    getBusinessById: vi.fn(),
  },
}));

vi.mock("@/core/location/hooks/useTerritoryFilter", () => ({
  useTerritoryFilter: () => ({ scope: "city", locationId: "loc-1" }),
  isTerritoryFilterReady: () => true,
  territoryFilterKey: () => "city:loc-1",
}));

import { useBusinessList } from "../useBusinessList";

function page(ids: string[], nextPage?: number) {
  return {
    businesses: ids.map((id) => ({ id })),
    nextPage,
  };
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function newClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

describe("useBusinessList pageSize cache identity (onda 290A empresas1)", () => {
  beforeEach(() => {
    getBusinessesList.mockReset();
  });

  it("superficies com pageSize diferente nao compartilham pagina em cache", async () => {
    // Portal territorial pede preview de 4; listagem de Empresas pede 12,
    // mesmo territorio/categoria/busca. O offset e pageParam * pageSize:
    // reusar a pagina de 4 na listagem faria a pagina seguinte comecar no
    // offset 12 e pular as empresas 5-12.
    getBusinessesList.mockImplementation(
      async ({ pageSize }: { pageSize: number }) =>
        pageSize === 4
          ? page(["b1", "b2", "b3", "b4"], 1)
          : page(
              Array.from({ length: 12 }, (_, i) => `b${i + 1}`),
              1,
            ),
    );

    const client = newClient();
    const preview = renderHook(() => useBusinessList({ pageSize: 4 }), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(preview.result.current.businesses).toHaveLength(4));

    const listing = renderHook(() => useBusinessList({ pageSize: 12 }), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(listing.result.current.businesses).toHaveLength(12));

    expect(getBusinessesList).toHaveBeenCalledTimes(2);
    expect(getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageParam: 0, pageSize: 4 }),
    );
    expect(getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageParam: 0, pageSize: 12 }),
    );
    expect(listing.result.current.businesses.map((b) => b.id)).toContain("b5");
  });

  it("mesmo pageSize continua reusando o cache", async () => {
    getBusinessesList.mockResolvedValue(page(["b1"], undefined));

    const client = newClient();
    const first = renderHook(() => useBusinessList({ pageSize: 4 }), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(first.result.current.businesses).toHaveLength(1));

    const second = renderHook(() => useBusinessList({ pageSize: 4 }), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(second.result.current.businesses).toHaveLength(1));

    expect(getBusinessesList).toHaveBeenCalledTimes(1);
  });

  it("erro de leitura nao vira lista vazia (isEmpty falso)", async () => {
    getBusinessesList.mockRejectedValue(new Error("falha de rede"));

    const { result } = renderHook(() => useBusinessList({}), {
      wrapper: wrapper(newClient()),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.businesses).toEqual([]);
    expect(result.current.isEmpty).toBe(false);
  });

  it("vazio real continua isEmpty", async () => {
    getBusinessesList.mockResolvedValue(page([], undefined));

    const { result } = renderHook(() => useBusinessList({}), {
      wrapper: wrapper(newClient()),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isError).toBe(false);
    expect(result.current.isEmpty).toBe(true);
  });
});
