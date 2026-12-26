import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useModuleTerritoryFilter } from "./useModuleTerritoryFilter";
import { useResolvedUserLocation } from "./useResolvedUserLocation";
import { useUserTerritory } from "./useUserTerritory";
import { createLocationRepository } from "../repositories/createLocationRepository";

vi.mock("./useUserTerritory", () => ({
  useUserTerritory: vi.fn(),
}));

vi.mock("./useResolvedUserLocation", () => ({
  useResolvedUserLocation: vi.fn(),
}));

vi.mock("../repositories/createLocationRepository", () => ({
  createLocationRepository: vi.fn(),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </MemoryRouter>
    );
  };
}

describe("useModuleTerritoryFilter", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useUserTerritory).mockReturnValue({
      loading: false,
      hasHome: false,
      homeDistrict: null,
      homeCity: null,
    } as never);

    vi.mocked(useResolvedUserLocation).mockReturnValue({
      isLoading: false,
      coords: null,
      location: null,
    } as never);

    vi.mocked(createLocationRepository).mockReturnValue({
      findByPath: vi.fn().mockResolvedValue(null),
      findDescendants: vi.fn().mockResolvedValue({ locations: [] }),
    } as never);
  });

  it("desligado não consulta nada (a página ainda resolve o próprio território)", async () => {
    const { rerender } = renderHook(
      ({ enabled }) => useModuleTerritoryFilter({ nearbyEnabled: false, enabled }),
      { wrapper: createWrapper(), initialProps: { enabled: false } },
    );
    expect(createLocationRepository).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await waitFor(() => expect(createLocationRepository).toHaveBeenCalled());
  });

  it("respeita activeMemberIds quando a rota resolve um grupo territorial", () => {
    const loc1 = "11111111-1111-4111-8111-111111111111";
    const loc2 = "22222222-2222-4222-8222-222222222222";
    const loc3 = "33333333-3333-4333-8333-333333333333";
    const routeResolved = {
      kind: "group",
      group: {
        id: "group-1",
        name: "Complexo Teste",
        members: [{ id: loc1 }, { id: loc2 }, { id: loc3 }],
      },
    } as never;

    const { result } = renderHook(
      () =>
        useModuleTerritoryFilter({
          routeResolved,
          activeMemberIds: [loc2],
          nearbyEnabled: false,
        }),
      { wrapper: createWrapper() },
    );

    expect(result.current.resolvedLocationIds).toEqual([loc2]);
    expect(result.current.territoryFilter).toEqual({
      scope: "location",
      location_id: loc2,
    });
    expect(result.current.source).toBe("url");
  });

  const cityId = "44444444-4444-4444-8444-444444444444";
  const childId = "55555555-5555-4555-8555-555555555555";
  const routeCity = {
    kind: "location",
    location: {
      id: cityId,
      name: "Cidade",
      geographic_path: "/br/ba/cidade",
      status: "active",
      metadata: {},
    },
  } as never;

  it("erro de descendentes nao degrada para exact match silencioso", async () => {
    vi.mocked(createLocationRepository).mockReturnValue({
      findByPath: vi.fn().mockResolvedValue(null),
      findDescendants: vi.fn().mockRejectedValue(new Error("db down")),
    } as never);
    const { result } = renderHook(
      () => useModuleTerritoryFilter({ routeResolved: routeCity, nearbyEnabled: false }),
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.resolvedLocationIds).toEqual([]);
    expect(result.current.territoryFilter).toEqual({ scope: "none" });
    expect(typeof result.current.refetch).toBe("function");
  });

  it("descendentes truncados (total_count > pagina) falham fechado", async () => {
    vi.mocked(createLocationRepository).mockReturnValue({
      findByPath: vi.fn().mockResolvedValue(null),
      findDescendants: vi.fn().mockResolvedValue({
        locations: [{ id: cityId }],
        total_count: 501,
      }),
    } as never);
    const { result } = renderHook(
      () => useModuleTerritoryFilter({ routeResolved: routeCity, nearbyEnabled: false }),
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.territoryFilter).toEqual({ scope: "none" });
  });

  it("descendentes vazios com include_self falham fechado", async () => {
    vi.mocked(createLocationRepository).mockReturnValue({
      findByPath: vi.fn().mockResolvedValue(null),
      findDescendants: vi.fn().mockResolvedValue({ locations: [], total_count: 0 }),
    } as never);
    const { result } = renderHook(
      () => useModuleTerritoryFilter({ routeResolved: routeCity, nearbyEnabled: false }),
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.resolvedLocationIds).toEqual([]);
  });

  it("expansao valida expoe descendentes sem erro", async () => {
    vi.mocked(createLocationRepository).mockReturnValue({
      findByPath: vi.fn().mockResolvedValue(null),
      findDescendants: vi.fn().mockResolvedValue({
        locations: [{ id: cityId }, { id: childId }],
        total_count: 2,
      }),
    } as never);
    const { result } = renderHook(
      () => useModuleTerritoryFilter({ routeResolved: routeCity, nearbyEnabled: false }),
      { wrapper: createWrapper() },
    );
    await waitFor(() =>
      expect(result.current.resolvedLocationIds).toEqual([cityId, childId]),
    );
    expect(result.current.error).toBeNull();
  });

  it("erro ao resolver filtro nao cai para fallback silencioso", async () => {
    vi.mocked(createLocationRepository).mockReturnValue({
      findByPath: vi.fn().mockRejectedValue(new Error("db down")),
      findDescendants: vi.fn().mockResolvedValue({ locations: [], total_count: 0 }),
    } as never);
    const { result } = renderHook(
      () =>
        useModuleTerritoryFilter({
          uiFilter: { stateSlug: "ba", citySlug: "cidade" },
          nearbyEnabled: false,
        }),
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.resolvedLocationIds).toEqual([]);
    expect(result.current.territoryFilter).toEqual({ scope: "none" });
  });
});
