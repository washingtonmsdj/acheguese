import { describe, expect, it } from "vitest";
import { deriveAdminClassifiedsMetricCards } from "../AdminClassificadosStats.model";

const idle = { data: undefined, isLoading: false, isError: false, isFetched: false };
const loading = { data: undefined, isLoading: true, isError: false, isFetched: false };
const failed = { data: undefined, isLoading: false, isError: true, isFetched: true };

describe("AdminClassificados metric cards (onda 329)", () => {
  it("não inventa zero antes de qualquer leitura, inclusive vendedores fora da aba", () => {
    const cards = deriveAdminClassifiedsMetricCards({
      stats: idle,
      categories: idle,
      sellers: idle,
    });
    expect(cards.totalAds.value).toBe("--");
    expect(cards.categories.value).toBe("--");
    expect(cards.sellers.value).toBe("--");
    expect(cards.sellers.subtitle).toContain("aba Vendedores");
  });

  it("erro de leitura não vira 0 nem 0/0", () => {
    const cards = deriveAdminClassifiedsMetricCards({
      stats: failed,
      categories: failed,
      sellers: failed,
    });
    expect(cards.totalAds).toMatchObject({ value: "--", loading: false });
    expect(cards.categories.value).toBe("--");
    expect(cards.sellers.value).toBe("--");
    expect(cards.totalAds.subtitle).toContain("Falha");
  });

  it("carregando sem dado é skeleton, não zero", () => {
    const cards = deriveAdminClassifiedsMetricCards({
      stats: loading,
      categories: loading,
      sellers: loading,
    });
    expect(cards.totalAds.loading).toBe(true);
    expect(cards.categories.loading).toBe(true);
    expect(cards.sellers.loading).toBe(true);
  });

  it("zero medido continua zero", () => {
    const cards = deriveAdminClassifiedsMetricCards({
      stats: { data: { total: 0, active: 0, pending: 0 }, isLoading: false, isError: false, isFetched: true },
      categories: {
        data: { totalCategories: 0, activeCategories: 0, totalSubcategories: 0 },
        isLoading: false,
        isError: false,
        isFetched: true,
      },
      sellers: {
        data: { totalSellers: 0, sellersWithActiveAds: 0 },
        isLoading: false,
        isError: false,
        isFetched: true,
      },
    });
    expect(cards.totalAds.value).toBe(0);
    expect(cards.categories.value).toBe("0/0");
    expect(cards.sellers.value).toBe(0);
  });

  it("contagem impossível ou inconsistente não é exibida como fato", () => {
    const cards = deriveAdminClassifiedsMetricCards({
      stats: { data: { total: 2, active: 2, pending: 1 }, isLoading: false, isError: false, isFetched: true },
      categories: {
        data: { totalCategories: 1, activeCategories: 3, totalSubcategories: Number.NaN },
        isLoading: false,
        isError: false,
        isFetched: true,
      },
      sellers: {
        data: { totalSellers: -1, sellersWithActiveAds: 0 },
        isLoading: false,
        isError: false,
        isFetched: true,
      },
    });
    expect(cards.totalAds.value).toBe("--");
    expect(cards.categories.value).toBe("--");
    expect(cards.sellers.value).toBe("--");
  });

  it("dado velho com refresh falho é rotulado como última leitura", () => {
    const cards = deriveAdminClassifiedsMetricCards({
      stats: { data: { total: 10, active: 7, pending: 2 }, isLoading: false, isError: true, isFetched: true },
      categories: idle,
      sellers: idle,
    });
    expect(cards.totalAds.value).toBe(10);
    expect(cards.totalAds.subtitle).toContain("última leitura");
  });
});
