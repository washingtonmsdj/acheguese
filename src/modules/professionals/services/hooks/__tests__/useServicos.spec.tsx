/**
 * #50 T1 — useServicos / useTopRatedProfessionals.
 * Mock só na fronteira (ProfessionalFacade = acesso a dados do core e
 * useTerritoryFilter = contexto de rota). Gate territorial, mapeamento
 * para ProfessionalItem e estados loading/empty/error são reais.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Professional } from "@/core/professional/types";
import { useServicos } from "../useServicos";
import { useTopRatedProfessionals } from "../useTopRatedProfessionals";

const facade = vi.hoisted(() => ({
  getProfessionals: vi.fn(),
  getProfessionalsList: vi.fn(),
}));

vi.mock("@/core/professional/services", () => ({
  ProfessionalFacade: { queries: facade },
}));

vi.mock("@/core/location/hooks/useTerritoryFilter", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/core/location/hooks/useTerritoryFilter")
    >();
  return { ...actual, useTerritoryFilter: () => ({ scope: "none" as const }) };
});

const professional = (id: string): Professional => ({
  professional_data_id: `pd-${id}`,
  id,
  profile_id: `profile-${id}`,
  slug: `prof-${id}`,
  name: `Profissional ${id}`,
  description: "desc",
  category: "eletricista",
  certifications: [],
  portfolio_images: [],
  status: "active",
  is_verified: false,
  is_accepting_clients: true,
  rating: 5,
  total_reviews: 1,
  total_jobs: 1,
  languages: ["pt-BR"],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
});

function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const locationFilter = { scope: "location", location_id: "loc-1" } as const;

beforeEach(() => {
  facade.getProfessionals.mockReset();
  facade.getProfessionalsList.mockReset();
});

describe("useServicos", () => {
  it("sem território resolvido não busca (fail-closed, lista vazia)", async () => {
    const { result } = renderHook(() => useServicos(), { wrapper: wrapper() });
    expect(result.current.professionals).toEqual([]);
    expect(result.current.initialLoading).toBe(false);
    expect(facade.getProfessionals).not.toHaveBeenCalled();
  });

  it("loading inicial, depois itens mapeados; 'todos'/busca vazia não filtram", async () => {
    facade.getProfessionals.mockResolvedValue([professional("1")]);
    const { result } = renderHook(
      () =>
        useServicos({
          filter: "todos",
          search: "",
          territoryFilter: locationFilter,
        }),
      { wrapper: wrapper() },
    );
    expect(result.current.initialLoading).toBe(true);
    await waitFor(() => expect(result.current.professionals).toHaveLength(1), { timeout: 10000 });
    expect(result.current.professionals[0].name).toBe("Profissional 1");
    expect(result.current.loading).toBe(false);
    expect(facade.getProfessionals).toHaveBeenCalledWith({
      sortBy: undefined,
      category: undefined,
      search: undefined,
      territoryFilter: locationFilter,
    });
  });

  it("categoria, busca e ordenação por rating chegam ao facade", async () => {
    facade.getProfessionals.mockResolvedValue([]);
    const { result } = renderHook(
      () =>
        useServicos({
          sortBy: "rating",
          filter: "encanador",
          search: "vazamento",
          territoryFilter: locationFilter,
        }),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.loading).toBe(false), { timeout: 10000 });
    expect(result.current.professionals).toEqual([]); // empty state
    expect(facade.getProfessionals).toHaveBeenCalledWith({
      sortBy: "rating",
      category: "encanador",
      search: "vazamento",
      territoryFilter: locationFilter,
    });
  });

  it("erro do facade não inventa itens: lista vazia e loading encerra", async () => {
    facade.getProfessionals.mockRejectedValue(new Error("data plane fora"));
    const { result } = renderHook(
      () => useServicos({ territoryFilter: locationFilter }),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.loading).toBe(false), { timeout: 10000 });
    expect(result.current.professionals).toEqual([]);
  });
});

describe("useTopRatedProfessionals", () => {
  it("respeita o limite e mapeia para ProfessionalItem", async () => {
    facade.getProfessionalsList.mockResolvedValue({
      professionals: [professional("1"), professional("2"), professional("3")],
      nextPage: undefined,
    });
    const { result } = renderHook(
      () =>
        useTopRatedProfessionals({ limit: 2, territoryFilter: locationFilter }),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.topRated).toHaveLength(2), { timeout: 10000 });
    expect(result.current.topRated.map((p) => p.id)).toEqual(["1", "2"]);
    expect(facade.getProfessionalsList).toHaveBeenCalledWith({
      pageParam: 0,
      category: undefined,
      territory: locationFilter,
    });
  });

  it("sem território não busca e retorna vazio", () => {
    const { result } = renderHook(() => useTopRatedProfessionals(), {
      wrapper: wrapper(),
    });
    expect(result.current.topRated).toEqual([]);
    expect(facade.getProfessionalsList).not.toHaveBeenCalled();
  });
});
