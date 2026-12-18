import { describe, expect, it } from "vitest";

import { resolveSortOnSearchChange } from "../pages/landing/hooks/searchSortPolicy";

describe("vitrine gastronomia — ordenacao ao buscar (onda 291A)", () => {
  it("inicio da busca sugere mais proximo sobre o padrao relevancia", () => {
    expect(
      resolveSortOnSearchChange({
        previousSearchQuery: "",
        nextSearchQuery: "pizza",
        currentSort: "relevance",
        userChoseSort: false,
      }),
    ).toBe("nearest");
  });

  it("refinar o termo nao forca nearest de novo apos voltar p/ relevancia", () => {
    expect(
      resolveSortOnSearchChange({
        previousSearchQuery: "pizza",
        nextSearchQuery: "pizzaria",
        currentSort: "relevance",
        userChoseSort: true,
      }),
    ).toBe("relevance");
  });

  it("escolha explicita do usuario vence mesmo no inicio da busca", () => {
    expect(
      resolveSortOnSearchChange({
        previousSearchQuery: "",
        nextSearchQuery: "acai",
        currentSort: "rating",
        userChoseSort: true,
      }),
    ).toBe("rating");
    expect(
      resolveSortOnSearchChange({
        previousSearchQuery: "",
        nextSearchQuery: "acai",
        currentSort: "relevance",
        userChoseSort: true,
      }),
    ).toBe("relevance");
  });

  it("sem transicao de busca, ordenacao atual e preservada", () => {
    expect(
      resolveSortOnSearchChange({
        previousSearchQuery: "pizza",
        nextSearchQuery: "",
        currentSort: "nearest",
        userChoseSort: false,
      }),
    ).toBe("nearest");
    expect(
      resolveSortOnSearchChange({
        previousSearchQuery: "  ",
        nextSearchQuery: "sushi",
        currentSort: "delivery_fee",
        userChoseSort: false,
      }),
    ).toBe("delivery_fee");
  });
});
