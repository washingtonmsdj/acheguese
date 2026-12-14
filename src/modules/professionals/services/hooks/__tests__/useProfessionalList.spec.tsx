/**
 * #50 T1 — useProfessionalList (paginação infinita da listagem).
 * Mock só na fronteira: ProfessionalFacade (dados) e useServicesLocation
 * (localização ativa). Gate de localização, paginação e erro são reais.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Professional } from "@/core/professional/types";
import { useProfessionalList } from "../useProfessionalList";

const facade = vi.hoisted(() => ({ getProfessionalsList: vi.fn() }));
const location = vi.hoisted(() => ({
  activeLocationId: "loc-1" as string | null,
  hasActiveLocation: true,
}));

vi.mock("@/core/professional/services", () => ({
  ProfessionalFacade: { queries: facade },
}));
vi.mock("../useServicesLocation", () => ({
  useServicesLocation: () => location,
}));

const professional = (id: string): Professional => ({
  professional_data_id: `pd-${id}`,
  id,
  profile_id: `profile-${id}`,
  name: `Profissional ${id}`,
  description: "desc",
  category: "pedreiro",
  certifications: [],
  portfolio_images: [],
  status: "active",
  is_verified: false,
  is_accepting_clients: true,
  rating: 4,
  total_reviews: 2,
  total_jobs: 3,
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

beforeEach(() => {
  facade.getProfessionalsList.mockReset();
  location.activeLocationId = "loc-1";
  location.hasActiveLocation = true;
});

describe("useProfessionalList", () => {
  it("sem localização ativa bloqueia a listagem e não busca", () => {
    location.activeLocationId = null;
    location.hasActiveLocation = false;
    const { result } = renderHook(() => useProfessionalList(), {
      wrapper: wrapper(),
    });
    expect(result.current.isLocationRequired).toBe(true);
    expect(result.current.professionals).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(facade.getProfessionalsList).not.toHaveBeenCalled();
  });

  it("enabled=false também não busca, mesmo com localização", () => {
    const { result } = renderHook(
      () => useProfessionalList({ enabled: false }),
      { wrapper: wrapper() },
    );
    expect(result.current.isLocationRequired).toBe(false);
    expect(facade.getProfessionalsList).not.toHaveBeenCalled();
  });

  it("pagina: achata páginas, hasNextPage segue nextPage, território vai ao facade", async () => {
    facade.getProfessionalsList
      .mockResolvedValueOnce({
        professionals: [professional("1"), professional("2")],
        nextPage: 1,
      })
      .mockResolvedValueOnce({
        professionals: [professional("3")],
        nextPage: undefined,
      });
    const { result } = renderHook(
      () =>
        useProfessionalList({
          filters: { category: "pedreiro", search: "muro" },
        }),
      { wrapper: wrapper() },
    );
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.professionals).toHaveLength(2), { timeout: 10000 });
    expect(result.current.hasNextPage).toBe(true);
    expect(result.current.totalCount).toBe(2);
    expect(facade.getProfessionalsList).toHaveBeenCalledWith({
      pageParam: 0,
      category: "pedreiro",
      search: "muro",
      territory: { scope: "location", location_id: "loc-1" },
    });

    await act(async () => { await result.current.fetchNextPage(); });
    await waitFor(() => expect(result.current.professionals).toHaveLength(3), { timeout: 10000 });
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("empty state: página vazia sem próxima página", async () => {
    facade.getProfessionalsList.mockResolvedValue({
      professionals: [],
      nextPage: undefined,
    });
    const { result } = renderHook(() => useProfessionalList(), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.loading).toBe(false), { timeout: 10000 });
    expect(result.current.professionals).toEqual([]);
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("erro do facade é exposto, sem itens inventados", async () => {
    facade.getProfessionalsList.mockRejectedValue(new Error("falha de rede"));
    const { result } = renderHook(() => useProfessionalList(), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.error).not.toBeNull(), { timeout: 10000 });
    expect(result.current.error?.message).toBe("falha de rede");
    expect(result.current.professionals).toEqual([]);
    expect(result.current.loading).toBe(false);
  });
});
