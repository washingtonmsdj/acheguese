import { describe, expect, it } from "vitest";
import {
  UNKNOWN_COUNT_LABEL,
  formatLandingCount,
  isLandingCountProven,
  type LandingCountState,
} from "./presentation";

const complete: LandingCountState = {
  isLoading: false,
  isError: false,
  isTerritoryLoading: false,
  hasNextPage: false,
  searchQuery: "",
  activeCategory: "all",
};

describe("contagens da listagem pública só com prova (onda 318A)", () => {
  it("lista completa e sem filtro de servidor prova a contagem", () => {
    expect(isLandingCountProven(complete)).toBe(true);
    expect(formatLandingCount(7, true)).toBe("7");
    expect(formatLandingCount(0, true)).toBe("0");
  });

  it("página parcial (hasNextPage) não vira total do território", () => {
    expect(isLandingCountProven({ ...complete, hasNextPage: true })).toBe(false);
  });

  it("busca ou categoria ativa não zera as demais categorias", () => {
    expect(isLandingCountProven({ ...complete, searchQuery: "padaria" })).toBe(false);
    expect(isLandingCountProven({ ...complete, searchQuery: "  " })).toBe(true);
    expect(isLandingCountProven({ ...complete, activeCategory: "saude" })).toBe(false);
  });

  it("loading, erro e território resolvendo são desconhecido, nunca zero", () => {
    expect(isLandingCountProven({ ...complete, isLoading: true })).toBe(false);
    expect(isLandingCountProven({ ...complete, isError: true })).toBe(false);
    expect(isLandingCountProven({ ...complete, isTerritoryLoading: true })).toBe(false);
    expect(formatLandingCount(0, false)).toBe(UNKNOWN_COUNT_LABEL);
    expect(formatLandingCount(12, false)).toBe(UNKNOWN_COUNT_LABEL);
  });
});
