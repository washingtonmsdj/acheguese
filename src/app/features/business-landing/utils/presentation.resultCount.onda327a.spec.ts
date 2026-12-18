import { describe, expect, it } from "vitest";
import {
  formatBusinessResultCountLabel,
  formatBusinessResultCountShort,
  isBusinessResultCountComplete,
} from "./presentation";

describe("onda327a contagem de resultados da listagem pública", () => {
  it("leitura completa prova o total, inclusive zero", () => {
    const state = { count: 12, hasNextPage: false };
    expect(isBusinessResultCountComplete(state)).toBe(true);
    expect(formatBusinessResultCountLabel(state)).toBe("12 empresas encontradas");
    expect(formatBusinessResultCountShort(state)).toBe("12");
    expect(formatBusinessResultCountLabel({ count: 1, hasNextPage: false })).toBe(
      "1 empresa encontrada",
    );
    expect(formatBusinessResultCountLabel({ count: 0, hasNextPage: false })).toBe(
      "0 empresas encontradas",
    );
  });

  it("página parcial não é total: N+ e zero é só até aqui", () => {
    expect(isBusinessResultCountComplete({ count: 12, hasNextPage: true })).toBe(false);
    expect(formatBusinessResultCountLabel({ count: 12, hasNextPage: true })).toBe(
      "12+ empresas encontradas",
    );
    expect(formatBusinessResultCountShort({ count: 12, hasNextPage: true })).toBe("12+");
    expect(formatBusinessResultCountLabel({ count: 0, hasNextPage: true })).toBe(
      "Nenhuma empresa encontrada até aqui",
    );
    // hasNextPage desconhecido (undefined) também não prova o fim.
    expect(formatBusinessResultCountLabel({ count: 3 })).toBe("3+ empresas encontradas");
  });

  it("loading e erro nunca viram zero encontrado", () => {
    expect(formatBusinessResultCountLabel({ count: 0, isLoading: true })).toBe(
      "Carregando empresas…",
    );
    expect(formatBusinessResultCountLabel({ count: 0, isError: true })).toBe(
      "Não foi possível carregar as empresas",
    );
    expect(formatBusinessResultCountShort({ count: 0, isLoading: true })).toBeNull();
    expect(formatBusinessResultCountShort({ count: 0, isError: true })).toBeNull();
    expect(
      isBusinessResultCountComplete({ count: 0, isError: true, hasNextPage: false }),
    ).toBe(false);
  });

  it("contagem inválida não vira número afirmado", () => {
    expect(formatBusinessResultCountShort({ count: Number.NaN, hasNextPage: false })).toBeNull();
    expect(
      formatBusinessResultCountLabel({ count: Number.POSITIVE_INFINITY, hasNextPage: false }),
    ).toBe("Nenhuma empresa encontrada até aqui");
  });
});
