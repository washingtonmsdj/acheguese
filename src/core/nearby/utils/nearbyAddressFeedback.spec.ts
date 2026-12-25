import { describe, expect, it } from "vitest";
import {
  resolveNearbyAddressFeedback,
  resolveNearbyTruncationNotice,
} from "./nearbyAddressFeedback";

const base = {
  hasRequest: true,
  inputMatchesRequest: true,
  isFetching: false,
  isError: false,
  isSuccess: false,
  hasResult: false,
};

describe("resolveNearbyAddressFeedback — erro ≠ não-encontrado ≠ silêncio (onda 282)", () => {
  it("erro de geocoding não é rotulado como endereço não encontrado", () => {
    const feedback = resolveNearbyAddressFeedback({ ...base, isError: true });
    expect(feedback?.kind).toBe("error");
    expect(feedback?.message).not.toContain("não encontrado");
    expect(feedback?.message).toContain("tente novamente");
  });

  it("sucesso sem resultado avisa não-encontrado (antes: silêncio)", () => {
    const feedback = resolveNearbyAddressFeedback({
      ...base,
      isSuccess: true,
      hasResult: false,
    });
    expect(feedback).toEqual({
      kind: "not-found",
      message: "Endereço não encontrado. Revise e tente novamente.",
    });
  });

  it("sucesso com resultado não mostra aviso", () => {
    expect(
      resolveNearbyAddressFeedback({
        ...base,
        isSuccess: true,
        hasResult: true,
      }),
    ).toBeNull();
  });

  it("sem submissão, buscando ou texto já editado: sem aviso obsoleto", () => {
    expect(
      resolveNearbyAddressFeedback({ ...base, hasRequest: false, isError: true }),
    ).toBeNull();
    expect(
      resolveNearbyAddressFeedback({ ...base, isFetching: true, isError: true }),
    ).toBeNull();
    expect(
      resolveNearbyAddressFeedback({
        ...base,
        inputMatchesRequest: false,
        isSuccess: true,
      }),
    ).toBeNull();
  });
});

describe("resolveNearbyTruncationNotice — truncamento sinalizado (onda 282)", () => {
  it("grade menor que o recorte filtrado é sinalizada", () => {
    expect(
      resolveNearbyTruncationNotice({
        visibleCount: 8,
        filteredCount: 37,
        queriedCount: 37,
        queryLimit: 100,
      }),
    ).toBe("Mostrando 8 de 37 resultados neste recorte.");
  });

  it("teto da consulta atingido é sinalizado mesmo sem corte na grade", () => {
    const notice = resolveNearbyTruncationNotice({
      visibleCount: 5,
      filteredCount: 5,
      queriedCount: 100,
      queryLimit: 100,
    });
    expect(notice).toContain("limite de 100 empresas");
  });

  it("ambos os cortes aparecem juntos", () => {
    const notice = resolveNearbyTruncationNotice({
      visibleCount: 8,
      filteredCount: 100,
      queriedCount: 100,
      queryLimit: 100,
    });
    expect(notice).toContain("Mostrando 8 de 100");
    expect(notice).toContain("limite de 100 empresas");
  });

  it("lista completa não gera aviso", () => {
    expect(
      resolveNearbyTruncationNotice({
        visibleCount: 6,
        filteredCount: 6,
        queriedCount: 6,
        queryLimit: 100,
      }),
    ).toBeNull();
    expect(
      resolveNearbyTruncationNotice({
        visibleCount: 0,
        filteredCount: 0,
        queriedCount: 0,
        queryLimit: 100,
      }),
    ).toBeNull();
  });
});
