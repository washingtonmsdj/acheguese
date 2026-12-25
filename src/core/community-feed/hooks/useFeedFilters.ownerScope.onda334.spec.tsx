import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCommunityFilters } from "./useFeedFilters";

describe("useCommunityFilters — escopo por conta/perfil (onda 334B)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  it("não vaza filtro persistido de uma conta para outra no mesmo navegador", () => {
    localStorage.setItem(
      "community_filters_v2:perfil-a",
      JSON.stringify({
        locationScope: "city",
        sortBy: "populares",
        tagFilter: "feira",
        postTypeFilter: "Pergunta",
      }),
    );

    const { result, rerender } = renderHook(
      ({ ownerProfileId }: { ownerProfileId: string }) => useCommunityFilters(ownerProfileId),
      { initialProps: { ownerProfileId: "perfil-a" } },
    );
    expect(result.current.immediateFilters.tagFilter).toBe("feira");
    expect(result.current.immediateFilters.locationScope).toBe("city");

    rerender({ ownerProfileId: "perfil-b" });

    // Conta B começa do padrão dela, sem tag/escopo da conta A —
    // nem no filtro imediato, nem no debounced.
    expect(result.current.immediateFilters).toEqual({
      locationScope: "neighborhood",
      sortBy: "recentes",
      tagFilter: null,
      postTypeFilter: null,
    });
    expect(result.current.filters.tagFilter).toBeNull();

    // E a persistência da conta B não sobrescreve a da conta A.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(
      JSON.parse(localStorage.getItem("community_filters_v2:perfil-a") ?? "{}")
        .tagFilter,
    ).toBe("feira");
  });

  it("resetFilters volta ao padrão, não ao filtro persistido", () => {
    localStorage.setItem(
      "community_filters_v2:perfil-a",
      JSON.stringify({
        locationScope: "city",
        sortBy: "populares",
        tagFilter: "feira",
        postTypeFilter: null,
      }),
    );

    const { result } = renderHook(() => useCommunityFilters("perfil-a"));
    expect(result.current.immediateFilters.tagFilter).toBe("feira");

    act(() => {
      result.current.resetFilters();
    });

    expect(result.current.immediateFilters).toEqual({
      locationScope: "neighborhood",
      sortBy: "recentes",
      tagFilter: null,
      postTypeFilter: null,
    });
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it("ignora a chave global antiga e normaliza campo inválido sem derrubar os demais", () => {
    // Chave global pré-escopo: não pode ser herdada por nenhuma conta.
    localStorage.setItem(
      "community_filters_v2",
      JSON.stringify({
        locationScope: "city",
        sortBy: "populares",
        tagFilter: "herdada",
        postTypeFilter: null,
      }),
    );
    localStorage.setItem(
      "community_filters_v2:perfil-a",
      JSON.stringify({
        locationScope: "street",
        sortBy: "inexistente",
        tagFilter: "  ",
        postTypeFilter: "Pergunta",
      }),
    );

    const { result } = renderHook(() => useCommunityFilters("perfil-a"));

    expect(result.current.immediateFilters).toEqual({
      locationScope: "street",
      sortBy: "recentes",
      tagFilter: null,
      postTypeFilter: "Pergunta",
    });
  });
});
