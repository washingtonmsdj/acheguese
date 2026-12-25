import { describe, expect, it } from "vitest";
import {
  formatVerificationCount,
  resolveVerificationTabState,
} from "./adminVerificationsListState";

const LIMIT = 100;

describe("resolveVerificationTabState (onda 283A)", () => {
  it("erro de leitura nao vira lista vazia", () => {
    expect(
      resolveVerificationTabState({
        isLoading: false,
        isError: true,
        itemCount: 0,
        total: undefined,
        limit: LIMIT,
      }),
    ).toEqual({ kind: "error", capped: false, hiddenCount: null });
  });

  it("vazio provado continua vazio", () => {
    expect(
      resolveVerificationTabState({
        isLoading: false,
        isError: false,
        itemCount: 0,
        total: 0,
        limit: LIMIT,
      }).kind,
    ).toBe("empty");
  });

  it("loading nao e vazio nem erro", () => {
    expect(
      resolveVerificationTabState({
        isLoading: true,
        isError: false,
        itemCount: 0,
        total: undefined,
        limit: LIMIT,
      }).kind,
    ).toBe("loading");
  });

  it("teto atingido com total maior sinaliza quantos ficaram fora", () => {
    expect(
      resolveVerificationTabState({
        isLoading: false,
        isError: false,
        itemCount: 100,
        total: 137,
        limit: LIMIT,
      }),
    ).toEqual({ kind: "list", capped: true, hiddenCount: 37 });
  });

  it("teto atingido sem total conhecido ainda sinaliza truncamento possivel", () => {
    expect(
      resolveVerificationTabState({
        isLoading: false,
        isError: false,
        itemCount: 100,
        total: undefined,
        limit: LIMIT,
      }),
    ).toEqual({ kind: "list", capped: true, hiddenCount: null });
  });

  it("lista completa exatamente no teto nao e truncamento", () => {
    expect(
      resolveVerificationTabState({
        isLoading: false,
        isError: false,
        itemCount: 100,
        total: 100,
        limit: LIMIT,
      }),
    ).toEqual({ kind: "list", capped: false, hiddenCount: null });
  });

  it("erro com itens em cache mantem a lista em vez de apagar a fila", () => {
    expect(
      resolveVerificationTabState({
        isLoading: false,
        isError: true,
        itemCount: 3,
        total: 3,
        limit: LIMIT,
      }).kind,
    ).toBe("list");
  });
});

describe("formatVerificationCount (onda 283A)", () => {
  it("stats em erro ou loading nao vira zero", () => {
    expect(
      formatVerificationCount({ isLoading: false, isError: true, total: undefined }),
    ).toBe("—");
    expect(
      formatVerificationCount({ isLoading: true, isError: false, total: undefined }),
    ).toBe("…");
  });

  it("zero provado continua zero", () => {
    expect(
      formatVerificationCount({ isLoading: false, isError: false, total: 0 }),
    ).toBe("0");
  });

  it("aba usa o total real, nao o length da amostra com teto", () => {
    expect(
      formatVerificationCount({
        isLoading: false,
        isError: false,
        total: 137,
        itemCount: 100,
        limit: LIMIT,
      }),
    ).toBe("137");
  });

  it("sem total, amostra no teto e marcada com +", () => {
    expect(
      formatVerificationCount({
        isLoading: false,
        isError: false,
        total: undefined,
        itemCount: 100,
        limit: LIMIT,
      }),
    ).toBe("100+");
  });

  it("stats defasado nao esconde itens ja exibidos", () => {
    expect(
      formatVerificationCount({
        isLoading: false,
        isError: false,
        total: 2,
        itemCount: 5,
        limit: LIMIT,
      }),
    ).toBe("5");
  });
});
