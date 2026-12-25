import { describe, expect, it, vi } from "vitest";

// Onda 27 (Empresas C): preco do catalogo no formato brasileiro nao
// pode virar outro dinheiro em silencio — "1.500" era gravado R$ 1,50,
// "1.234,56" era rejeitado, 3 casas arredondavam no DECIMAL(10,2) e
// acima do teto o dono recebia o erro cru do banco.
const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: { from: mocks.from } }));

import {
  formatCatalogPriceInput,
  isValidCatalogPrice,
  parseCatalogPriceInput,
} from "./catalogPrice";
import {
  businessCatalogService,
  type CatalogInput,
} from "@/core/business/services/businessCatalogService";

describe("parseCatalogPriceInput (onda 27)", () => {
  it("vazio e consultar preco (null), zero e gratuito", () => {
    expect(parseCatalogPriceInput("")).toBeNull();
    expect(parseCatalogPriceInput("   ")).toBeNull();
    expect(parseCatalogPriceInput("0")).toBe(0);
    expect(parseCatalogPriceInput("0,00")).toBe(0);
  });

  it("formato brasileiro: milhar com ponto e decimal com virgula", () => {
    expect(parseCatalogPriceInput("1.500")).toBe(1500);
    expect(parseCatalogPriceInput("1.234,56")).toBe(1234.56);
    expect(parseCatalogPriceInput("1.234.567,89")).toBe(1234567.89);
    expect(parseCatalogPriceInput("25,50")).toBe(25.5);
    expect(parseCatalogPriceInput("25,5")).toBe(25.5);
    expect(parseCatalogPriceInput("R$ 25,50")).toBe(25.5);
    expect(parseCatalogPriceInput(" 25,50 ")).toBe(25.5);
  });

  it("ponto decimal curto sem virgula segue aceito", () => {
    expect(parseCatalogPriceInput("25.50")).toBe(25.5);
    expect(parseCatalogPriceInput("25.5")).toBe(25.5);
    expect(parseCatalogPriceInput("1500")).toBe(1500);
  });

  it("3 casas e formato quebrado sao recusados, nunca arredondados", () => {
    expect(parseCatalogPriceInput("25,505")).toBeUndefined();
    expect(parseCatalogPriceInput("10,999")).toBeUndefined();
    expect(parseCatalogPriceInput("12.34,56")).toBeUndefined();
    expect(parseCatalogPriceInput("1,234.56")).toBeUndefined();
    expect(parseCatalogPriceInput("-5")).toBeUndefined();
    expect(parseCatalogPriceInput("abc")).toBeUndefined();
    expect(parseCatalogPriceInput("25,")).toBeUndefined();
    expect(parseCatalogPriceInput(",50")).toBeUndefined();
    expect(parseCatalogPriceInput("1e3")).toBeUndefined();
  });

  it("teto DECIMAL(10,2): no limite aceita, acima recusa", () => {
    expect(parseCatalogPriceInput("99.999.999,99")).toBe(99999999.99);
    expect(parseCatalogPriceInput("100.000.000,00")).toBeUndefined();
    expect(parseCatalogPriceInput("999999999")).toBeUndefined();
  });
});

describe("formatCatalogPriceInput (onda 27)", () => {
  it("mostra no formato que o parse aceita (round-trip)", () => {
    expect(formatCatalogPriceInput(1500)).toBe("1.500,00");
    expect(formatCatalogPriceInput(1234.56)).toBe("1.234,56");
    expect(formatCatalogPriceInput(25.5)).toBe("25,50");
    expect(formatCatalogPriceInput(0)).toBe("0,00");
    expect(formatCatalogPriceInput(null)).toBe("");
    for (const value of [0, 25.5, 1500, 1234.56, 99999999.99]) {
      expect(parseCatalogPriceInput(formatCatalogPriceInput(value))).toBe(value);
    }
  });
});

describe("isValidCatalogPrice + writer (onda 27)", () => {
  it("validacao numerica: 2 casas e teto, sem arredondar calado", () => {
    expect(isValidCatalogPrice(25.5)).toBe(true);
    expect(isValidCatalogPrice(0)).toBe(true);
    expect(isValidCatalogPrice(99999999.99)).toBe(true);
    expect(isValidCatalogPrice(25.505)).toBe(false);
    expect(isValidCatalogPrice(100000000)).toBe(false);
    expect(isValidCatalogPrice(-1)).toBe(false);
    expect(isValidCatalogPrice(Number.NaN)).toBe(false);
    expect(isValidCatalogPrice("25.50")).toBe(false);
  });

  it("save recusa >2 casas e acima do teto antes de qualquer rede", async () => {
    const input: CatalogInput = {
      kind: "product",
      name: "Item",
      description: "",
      price: 25.505,
      active: true,
      category: "",
      image: null,
    };
    await expect(
      businessCatalogService.save("owner-1", input),
    ).rejects.toThrow("preço válido");
    await expect(
      businessCatalogService.save("owner-1", { ...input, price: 100000000 }),
    ).rejects.toThrow(
      "O preço máximo do catálogo é R$ 99.999.999,99. Confira o valor digitado.",
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
