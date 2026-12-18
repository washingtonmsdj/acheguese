import { describe, expect, it } from "vitest";

import type { ProductRecord } from "../types";
import { mapProductRecordToProduct } from "./business.mappers";

const ownerProfileId = "11111111-1111-4111-8111-111111111111";
const assetId = "22222222-2222-4222-8222-222222222222";

function productRecord(imagem?: string): ProductRecord {
  return {
    id: "product-1",
    profile_id: ownerProfileId,
    nome: "Produto",
    descricao: "Descricao",
    preco: 10,
    imagem,
    categoria: "geral",
    estoque: 3,
    ativo: true,
    destaque: false,
    promocao: false,
    created_at: "2026-12-18T00:00:00.000Z",
  };
}

describe("mapProductRecordToProduct image_url", () => {
  it("resolves a canonical gallery reference to a public URL for visitors", () => {
    const product = mapProductRecordToProduct(
      productRecord(
        `storage://media-assets/${ownerProfileId}/business_gallery/v1/${assetId}.jpg`,
      ),
    );

    expect(product.image_url).toBeDefined();
    expect(product.image_url).not.toContain("storage://");
    expect(product.image_url).toMatch(
      new RegExp(
        `/storage/v1/object/public/media-assets/${ownerProfileId}/business_gallery/v1/${assetId}\\.jpg$`,
      ),
    );
  });

  it("keeps a code-owned relative fixture path", () => {
    expect(
      mapProductRecordToProduct(productRecord("/images/fixture.jpg"))
        .image_url,
    ).toBe("/images/fixture.jpg");
  });

  it("drops an arbitrary external URL instead of leaking it to <img src>", () => {
    expect(
      mapProductRecordToProduct(
        productRecord("https://tracker.example/pixel.jpg"),
      ).image_url,
    ).toBeUndefined();
  });

  it("maps a missing image to undefined, never an empty or raw reference", () => {
    expect(mapProductRecordToProduct(productRecord()).image_url).toBeUndefined();
    expect(mapProductRecordToProduct(productRecord("")).image_url).toBeUndefined();
  });
});
