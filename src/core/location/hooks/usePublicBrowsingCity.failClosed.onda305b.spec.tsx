import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  parsePublicBrowsingCityFromPathname,
  usePublicBrowsingCity,
} from "./usePublicBrowsingCity";
import { useUserTerritory } from "./useUserTerritory";

const routerState = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: routerState.pathname }),
}));

vi.mock("./useUserTerritory", () => ({
  useUserTerritory: vi.fn(),
}));

const STORAGE_KEY = "acheguese:last-browsing-city";

describe("usePublicBrowsingCity fail-closed (onda 305B)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    routerState.pathname = "/";
    localStorage.clear();
    vi.mocked(useUserTerritory).mockReturnValue({
      homeCity: null,
    } as never);
  });

  it("rejeita cidade inválida na URL em vez de apresentá-la como território", () => {
    expect(parsePublicBrowsingCityFromPathname("/ba/..%2Fadmin")).toBeNull();
    expect(parsePublicBrowsingCityFromPathname("/ba/são-paulo")).toBeNull();
    expect(parsePublicBrowsingCityFromPathname("/ba/-salvador-")).toBeNull();
    expect(parsePublicBrowsingCityFromPathname("/BA/SALVADOR")).toEqual({
      state: "ba",
      city: "salvador",
    });
  });

  it("ignora storage adulterado com traversal e cai no padrão honesto", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: "ba", city: "../admin" }),
    );

    const { result } = renderHook(() => usePublicBrowsingCity());

    expect(result.current.active.source).toBe("default");
    expect(result.current.cityBasePath).not.toContain("..");
  });

  it("ignora storage com estado fora do formato de UF", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: "bahia", city: "salvador" }),
    );

    const { result } = renderHook(() => usePublicBrowsingCity());

    expect(result.current.active.source).toBe("default");
  });

  it("ignora cidade da conta com path malformado", () => {
    vi.mocked(useUserTerritory).mockReturnValue({
      homeCity: { id: "1", name: "X", path: "/bahia/salvador" },
    } as never);

    const { result } = renderHook(() => usePublicBrowsingCity());

    expect(result.current.active.source).toBe("default");
  });

  it("setSelectedCity inválido lança sem persistir nem aplicar", () => {
    const { result } = renderHook(() => usePublicBrowsingCity());
    const before = result.current.active;

    expect(() =>
      act(() => result.current.setSelectedCity("", "")),
    ).toThrow();
    expect(() =>
      act(() => result.current.setSelectedCity("ba", "../admin")),
    ).toThrow();

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(result.current.active).toEqual(before);
  });

  it("falha ao persistir não derruba a seleção válida", () => {
    const { result } = renderHook(() => usePublicBrowsingCity());
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("quota");
      });

    act(() => result.current.setSelectedCity("ba", "salvador"));

    expect(result.current.active).toEqual({
      state: "ba",
      city: "salvador",
      source: "selector",
    });
    setItem.mockRestore();
  });

  it("cidade válida da URL segue vencendo e persistindo", () => {
    routerState.pathname = "/ba/feira-de-santana/empresas";

    const { result } = renderHook(() => usePublicBrowsingCity());

    expect(result.current.active).toEqual({
      state: "ba",
      city: "feira-de-santana",
      source: "url",
    });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")).toEqual({
      state: "ba",
      city: "feira-de-santana",
    });
  });
});
