import { describe, expect, it } from "vitest";
import { mapProductRecordToProduct } from "../business.mappers";
import { resolveProductPrice } from "@/shared/utils/currency";
import type { ProductRecord } from "@/core/business/types";

function record(overrides: Partial<ProductRecord>): ProductRecord {
  return {
    id: "p1",
    profile_id: "biz1",
    nome: "Item",
    ativo: true,
    destaque: false,
    promocao: false,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

// Onda 291A: preco ausente ("consultar preco", preco null no banco) nao
// pode virar 0 (gratis) no mapper — os juizes de exibicao das ondas
// 287A/288A so veem o que o mapper entrega.
describe("mapProductRecordToProduct preco null x 0 (onda 291A)", () => {
  it("preco null permanece null, nao gratis", () => {
    const product = mapProductRecordToProduct(record({ preco: null }));
    expect(product.price).toBeNull();
    expect(
      resolveProductPrice(product.price, product.promotional_price)
        .displayPrice,
    ).toBeNull();
  });

  it("preco ausente (undefined) permanece null", () => {
    expect(mapProductRecordToProduct(record({})).price).toBeNull();
  });

  it("preco 0 explicito continua 0 (gratis de verdade)", () => {
    const product = mapProductRecordToProduct(record({ preco: 0 }));
    expect(product.price).toBe(0);
    expect(
      resolveProductPrice(product.price, product.promotional_price)
        .displayPrice,
    ).toBe(0);
  });

  it("preco valido e preservado", () => {
    expect(mapProductRecordToProduct(record({ preco: 25.5 })).price).toBe(25.5);
  });

  it("preco invalido (negativo/NaN/Infinity) vira null, nao exibivel", () => {
    expect(mapProductRecordToProduct(record({ preco: -5 })).price).toBeNull();
    expect(
      mapProductRecordToProduct(record({ preco: Number.NaN })).price,
    ).toBeNull();
    expect(
      mapProductRecordToProduct(record({ preco: Number.POSITIVE_INFINITY }))
        .price,
    ).toBeNull();
  });

  it("promo valida resgata item sem preco regular; promo 0 conta", () => {
    const product = mapProductRecordToProduct(
      record({ preco: null, preco_promocional: 0 }),
    );
    expect(product.price).toBeNull();
    expect(product.promotional_price).toBe(0);
    expect(
      resolveProductPrice(product.price, product.promotional_price)
        .displayPrice,
    ).toBe(0);
  });
});
