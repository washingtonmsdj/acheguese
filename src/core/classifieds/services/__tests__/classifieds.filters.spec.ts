import { describe, expect, it } from "vitest";
import {
  classifiedPriceLabel,
  isClassifiedDonation,
  matchesClassifiedDonation,
  matchesClassifiedPrice,
  matchesClassifiedSearch,
  matchesSellerSearch,
  normalizeClassifiedPriceRange,
  resolveClassifiedPrice,
} from "../classifieds.filters";

const sofa = {
  title: "Sofá de couro",
  description: "Três lugares, pouco uso",
  category: "Móveis",
  territory: { name: "Santa Cruz" },
  seller_name: "João",
};

describe("classifieds.filters", () => {
  it("busca sem acento/caixa e multi-termo entre campos", () => {
    expect(matchesClassifiedSearch(sofa, "sofa")).toBe(true);
    expect(matchesClassifiedSearch(sofa, "SOFA couro")).toBe(true);
    expect(matchesClassifiedSearch(sofa, "moveis santa")).toBe(true);
    expect(matchesClassifiedSearch(sofa, "sofa geladeira")).toBe(false);
    expect(matchesClassifiedSearch(sofa, "  ")).toBe(true);
  });

  it("preço máximo 0 é teto válido (só grátis)", () => {
    const range = normalizeClassifiedPriceRange(undefined, 0);
    expect(matchesClassifiedPrice(0, range)).toBe(true);
    expect(matchesClassifiedPrice(10, range)).toBe(false);
  });

  it("faixa invertida é ordenada; NaN/negativo ignorado", () => {
    expect(normalizeClassifiedPriceRange(500, 100)).toEqual({
      priceMin: 100,
      priceMax: 500,
    });
    expect(normalizeClassifiedPriceRange(Number.NaN, -5)).toEqual({
      priceMin: undefined,
      priceMax: undefined,
    });
    expect(matchesClassifiedPrice(Number.NaN, { priceMax: 100 })).toBe(false);
  });

  it("doação=0 e sob consulta=null não se confundem", () => {
    expect(resolveClassifiedPrice("gratis", "999")).toBe(0);
    expect(resolveClassifiedPrice("sob_consulta", "999")).toBeNull();
    expect(classifiedPriceLabel(0)).toBe("Grátis");
    expect(classifiedPriceLabel(null)).toBe("Sob consulta");
    expect(classifiedPriceLabel(250)).toContain("250");
    // faixa só-grátis não traz sob consulta; sem faixa traz
    expect(matchesClassifiedPrice(null, { priceMax: 0 })).toBe(false);
    expect(matchesClassifiedPrice(null, {})).toBe(true);
  });

  it("criação fixa/negociável nunca grava NaN, zero ou negativo", () => {
    expect(resolveClassifiedPrice("fixo", "250,50")).toBe(250.5);
    expect(resolveClassifiedPrice("negociavel", "abc")).toBeNull();
    expect(resolveClassifiedPrice("fixo", "0")).toBeNull();
    expect(resolveClassifiedPrice("fixo", "-10")).toBeNull();
    expect(resolveClassifiedPrice("fixo", "")).toBeNull();
  });

  it("só doações: só preço 0, sob consulta fora, desligado aceita tudo", () => {
    expect(isClassifiedDonation(0)).toBe(true);
    expect(isClassifiedDonation(null)).toBe(false);
    expect(isClassifiedDonation(1)).toBe(false);
    expect(isClassifiedDonation(Number.NaN)).toBe(false);
    expect(matchesClassifiedDonation(0, true)).toBe(true);
    expect(matchesClassifiedDonation(null, true)).toBe(false);
    expect(matchesClassifiedDonation(250, true)).toBe(false);
    expect(matchesClassifiedDonation(-5, true)).toBe(false);
    expect(matchesClassifiedDonation(null, false)).toBe(true);
    expect(matchesClassifiedDonation(250, undefined)).toBe(true);
  });

  it("busca de vendedor sem acento por nome, bairro e anúncio", () => {
    const vendedor = {
      name: "João da Silva",
      territory_name: "Santa Cruz",
      featured_ads: [{ title: "Sofá de couro" }],
    };
    expect(matchesSellerSearch(vendedor, "joao")).toBe(true);
    expect(matchesSellerSearch(vendedor, "silva santa")).toBe(true);
    expect(matchesSellerSearch(vendedor, "joao sofa")).toBe(true);
    expect(matchesSellerSearch(vendedor, "joao geladeira")).toBe(false);
  });
});
