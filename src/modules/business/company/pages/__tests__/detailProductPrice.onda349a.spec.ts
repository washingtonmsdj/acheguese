import { describe, expect, it } from "vitest";
import { resolveDetailProductPriceLabel } from "../detailProductPrice";

describe("onda349a — preço da grade do detalhe público", () => {
  it("promocional igual/maior/negativo/não-finito não sobe nem inventa preço", () => {
    for (const promotional_price of [50, 80, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(resolveDetailProductPriceLabel({ price: 50, promotional_price })).toContain("50,00");
    }
  });

  it("desconto provado (inclusive zero) é o preço exibido", () => {
    expect(resolveDetailProductPriceLabel({ price: 50, promotional_price: 30 })).toContain("30,00");
    expect(resolveDetailProductPriceLabel({ price: 50, promotional_price: 0 })).toContain("0,00");
    expect(resolveDetailProductPriceLabel({ price: 50 })).toContain("50,00");
  });

  it("regular inválido usa promocional provado; nenhum provado consulta, sem quebrar", () => {
    expect(resolveDetailProductPriceLabel({ price: Number.NaN, promotional_price: 30 })).toContain("30,00");
    expect(resolveDetailProductPriceLabel({ price: -5, promotional_price: 30 })).toContain("30,00");
    for (const product of [
      { price: Number.NaN },
      { price: Number.POSITIVE_INFINITY, promotional_price: -1 },
      { price: -5 },
    ]) {
      expect(resolveDetailProductPriceLabel(product)).toBe("Consultar preço");
    }
  });
});
