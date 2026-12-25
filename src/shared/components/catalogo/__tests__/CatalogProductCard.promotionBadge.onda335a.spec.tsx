import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CatalogProductCard from "../CatalogProductCard";

type CardProduct = Parameters<typeof CatalogProductCard>[0]["product"];

function product(overrides: Partial<CardProduct>): CardProduct {
  return {
    id: "p1",
    name: "Bolo de cenoura",
    description: null,
    price: 50,
    image_url: null,
    category: "doces",
    featured: false,
    promotion: true,
    promotional_price: null,
    ...overrides,
  };
}

function badgeCount(overrides: Partial<CardProduct>): number {
  const { unmount } = render(
    <CatalogProductCard product={product(overrides)} />,
  );
  const count = screen.queryAllByText("Promoção").length;
  unmount();
  return count;
}

describe("CatalogProductCard — selo Promoção só com desconto em vigor (onda335a)", () => {
  it("flag promocao sem preço promocional válido não anuncia desconto", () => {
    // Ausente, igual ao regular, acima do regular e inválido: nenhum é
    // desconto — o selo seria promessa falsa ao visitante.
    expect(badgeCount({ promotional_price: null })).toBe(0);
    expect(badgeCount({ promotional_price: undefined })).toBe(0);
    expect(badgeCount({ promotional_price: 50 })).toBe(0);
    expect(badgeCount({ promotional_price: 80 })).toBe(0);
    expect(badgeCount({ promotional_price: Number.NaN })).toBe(0);
    expect(badgeCount({ promotional_price: -10 })).toBe(0);
    expect(
      badgeCount({ promotional_price: Number.POSITIVE_INFINITY }),
    ).toBe(0);
  });

  it("desconto válido em vigor mostra o selo (0 é oferta válida)", () => {
    expect(badgeCount({ promotional_price: 39.9 })).toBe(1);
    expect(badgeCount({ promotional_price: 0 })).toBe(1);
    // Sem regular válido, o promocional válido é o preço do visitante
    // (semântica 287A/334A).
    expect(badgeCount({ price: null, promotional_price: 39.9 })).toBe(1);
  });

  it("sem flag de promoção não há selo, mesmo com preço menor gravado", () => {
    expect(
      badgeCount({ promotion: false, promotional_price: 39.9 }),
    ).toBe(0);
  });

  it("regular zero não vira desconto: promocional acima de grátis não sela", () => {
    expect(badgeCount({ price: 0, promotional_price: 5 })).toBe(0);
  });
});
