import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  isTerritoryFilterReady,
  territoryFilterKey,
  useTerritoryFilter,
} from "./useTerritoryFilter";
import { useActiveTerritory } from "./useActiveTerritory";
import { useLocationContext } from "./useLocationContext";
import { useUserTerritory } from "./useUserTerritory";
import type { TerritoryFilter } from "../types";

vi.mock("./useLocationContext", () => ({ useLocationContext: vi.fn() }));
vi.mock("./useActiveTerritory", () => ({ useActiveTerritory: vi.fn() }));
vi.mock("./useUserTerritory", () => ({ useUserTerritory: vi.fn() }));

function mockHome() {
  vi.mocked(useActiveTerritory).mockReturnValue({
    territoryMode: "bairro",
  } as never);
  vi.mocked(useUserTerritory).mockReturnValue({
    hasHome: true,
    homeDistrict: { id: "home-district" },
    homeCity: { id: "home-city" },
  } as never);
}

describe("useTerritoryFilter fail-closed (onda 312B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useLocationContext).mockReturnValue({
      activeTerritory: null,
    } as never);
    vi.mocked(useActiveTerritory).mockReturnValue({
      territoryMode: null,
    } as never);
    vi.mocked(useUserTerritory).mockReturnValue({
      hasHome: false,
      homeDistrict: null,
      homeCity: null,
    } as never);
  });

  it("grupo válido: trim + dedupe preservando ordem", () => {
    const route = {
      kind: "group",
      group: { members: [{ id: " loc-1 " }, { id: "loc-2" }, { id: "loc-1" }] },
    } as never;
    const { result } = renderHook(() => useTerritoryFilter(route));
    expect(result.current).toEqual({
      scope: "group",
      location_ids: ["loc-1", "loc-2"],
    });
  });

  it.each([
    ["membro vazio", { kind: "group", group: { members: [{ id: "loc-1" }, { id: "" }] } }],
    ["membro nulo", { kind: "group", group: { members: [null] } }],
    ["members não-array", { kind: "group", group: { members: "loc-1" } }],
    ["location vazia", { kind: "location", location: { id: "   " } }],
    ["location ausente", { kind: "location", location: null }],
    ["kind desconhecido", { kind: "city", location: { id: "loc-1" } }],
  ])("rota explícita %s -> none, sem cair para a casa", (_label, route) => {
    mockHome();
    const { result } = renderHook(() => useTerritoryFilter(route as never));
    expect(result.current).toEqual({ scope: "none" });
  });

  it("activeMemberIds com id inválido invalida o grupo (não estreita)", () => {
    const route = {
      kind: "group",
      group: { members: [{ id: "loc-1" }, { id: "loc-2" }] },
    } as never;
    const { result } = renderHook(() =>
      useTerritoryFilter(route, ["loc-1", ""]),
    );
    expect(result.current).toEqual({ scope: "none" });
  });

  it("casa com id vazio no modo bairro -> none, sem trocar de território", () => {
    vi.mocked(useActiveTerritory).mockReturnValue({
      territoryMode: "bairro",
    } as never);
    vi.mocked(useUserTerritory).mockReturnValue({
      hasHome: true,
      homeDistrict: { id: "" },
      homeCity: { id: "home-city" },
    } as never);
    vi.mocked(useLocationContext).mockReturnValue({
      activeTerritory: { type: "location", location: { id: "store-loc" } },
    } as never);
    const { result } = renderHook(() => useTerritoryFilter());
    expect(result.current).toEqual({ scope: "none" });
  });

  it("isTerritoryFilterReady rejeita filtro malformado de qualquer produtor", () => {
    expect(isTerritoryFilterReady({ scope: "location", location_id: "loc-1" })).toBe(true);
    expect(isTerritoryFilterReady({ scope: "group", location_ids: ["loc-1"] })).toBe(true);
    expect(isTerritoryFilterReady({ scope: "none" })).toBe(false);
    const invalid = [
      { scope: "location", location_id: "" },
      { scope: "location", location_id: "  " },
      { scope: "group", location_ids: [] },
      { scope: "group", location_ids: ["loc-1", ""] },
      { scope: "group", location_ids: "loc-1" },
      { scope: "city", location_id: "loc-1" },
      null,
      undefined,
    ] as unknown as TerritoryFilter[];
    for (const filter of invalid) {
      expect(isTerritoryFilterReady(filter)).toBe(false);
    }
  });

  it("territoryFilterKey não colide territórios distintos nem inválido com none", () => {
    expect(
      territoryFilterKey({ scope: "group", location_ids: ["a,b"] }),
    ).not.toBe(territoryFilterKey({ scope: "group", location_ids: ["a", "b"] }));
    // Ordem/duplicidade/espaços do mesmo grupo = mesma chave.
    expect(
      territoryFilterKey({ scope: "group", location_ids: ["b", " a ", "a"] }),
    ).toBe(territoryFilterKey({ scope: "group", location_ids: ["a", "b"] }));
    expect(
      territoryFilterKey({ scope: "location", location_id: "" }),
    ).not.toBe(territoryFilterKey({ scope: "none" }));
    expect(
      territoryFilterKey({ scope: "group", location_ids: [] }),
    ).not.toBe(territoryFilterKey({ scope: "none" }));
  });
});
