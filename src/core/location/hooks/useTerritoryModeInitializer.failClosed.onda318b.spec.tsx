import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useTerritoryModeInitializer } from "./useTerritoryModeInitializer";

const mocks = vi.hoisted(() => ({
  setTerritoryMode: vi.fn(),
  userTerritory: {
    hasHome: false,
    homeDistrict: null,
    homeCity: null,
    loading: false,
    error: true,
  },
}));

vi.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: "/ba/salvador/empresas" }),
}));
vi.mock("./useUserTerritory", () => ({
  useUserTerritory: () => mocks.userTerritory,
}));
vi.mock("./useActiveTerritory", () => ({
  useActiveTerritory: () => ({
    territoryMode: "bairro",
    setTerritoryMode: mocks.setTerritoryMode,
  }),
}));

describe("useTerritoryModeInitializer fail-closed (onda 318B)", () => {
  it("erro de leitura não rebaixa usuário a visitante", () => {
    renderHook(() => useTerritoryModeInitializer());
    expect(mocks.setTerritoryMode).not.toHaveBeenCalled();
  });

  it("sem casa comprovado continua visitante (modo null)", () => {
    mocks.userTerritory = { ...mocks.userTerritory, error: false };
    renderHook(() => useTerritoryModeInitializer());
    expect(mocks.setTerritoryMode).toHaveBeenCalledWith(null);
  });
});
