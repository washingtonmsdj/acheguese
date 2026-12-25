import { describe, expect, it } from "vitest";
import { formatBrlForInput, parseBrlInputToCents } from "./currency";

describe("parseBrlInputToCents (onda302a, cartão 196)", () => {
  it("ponto é milhar pt-BR, nunca decimal", () => {
    expect(parseBrlInputToCents("1.500")).toBe(150000);
    expect(parseBrlInputToCents("1.500,00")).toBe(150000);
    expect(parseBrlInputToCents("1.234.567,89")).toBe(123456789);
  });
  it("aceita inteiro, vírgula decimal de 1-2 casas, R$ e zero", () => {
    expect(parseBrlInputToCents("50")).toBe(5000);
    expect(parseBrlInputToCents("25,5")).toBe(2550);
    expect(parseBrlInputToCents("R$ 1.234,56")).toBe(123456);
    expect(parseBrlInputToCents("0")).toBe(0);
    expect(parseBrlInputToCents(" 0,00 ")).toBe(0);
  });
  it("fail-closed: ponto-decimal, >2 casas, lixo, vazio e negativo viram null", () => {
    for (const raw of ["25.50", "1.5", "10,999", "abc", "", "  ", "-5", "1,2,3", "R$"]) {
      expect(parseBrlInputToCents(raw)).toBeNull();
    }
  });
  it("round-trip de edição: formatBrlForInput reabre e salva o mesmo valor", () => {
    for (const value of [0, 25.5, 1500, 1234567.89]) {
      expect(parseBrlInputToCents(formatBrlForInput(value))).toBe(Math.round(value * 100));
    }
    expect(formatBrlForInput(1500)).toBe("1.500,00");
  });
});
