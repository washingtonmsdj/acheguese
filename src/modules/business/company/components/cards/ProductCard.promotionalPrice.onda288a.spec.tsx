import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { resolveProductPrice } from "@/shared/utils/currency";
import { ProductCard } from "./ProductCard";

const base = {
  id: "p1",
  name: "Bolo de cenoura",
  price: 25,
  category: "doces",
  image_url: null,
};

describe("ProductCard detalhe — preço promocional SSOT (onda288a)", () => {
  it("promo válida mostra oferta e risca o regular", () => {
    render(<ProductCard product={{ ...base, promotional_price: 19.9 }} />);

    expect(screen.getByText(/19,90/)).toBeTruthy();
    expect(screen.getByText(/25,00/).className).toContain("line-through");
    expect(screen.getByText(/Oferta/)).toBeTruthy();
  });

  it("promo 0 é grátis válido, não some pela truthiness", () => {
    render(<ProductCard product={{ ...base, promotional_price: 0 }} />);

    expect(screen.getByText(/0,00/)).toBeTruthy();
    expect(screen.getByText(/25,00/).className).toContain("line-through");
    expect(screen.getByText(/Oferta/)).toBeTruthy();
  });

  it("promo >= regular não anuncia oferta falsa nem eleva o preço", () => {
    const { rerender } = render(
      <ProductCard product={{ ...base, promotional_price: 30 }} />,
    );

    expect(screen.getByText(/25,00/)).toBeTruthy();
    expect(screen.queryByText(/30,00/)).toBeNull();
    expect(screen.queryByText(/Oferta/)).toBeNull();

    rerender(<ProductCard product={{ ...base, promotional_price: 25 }} />);
    expect(screen.queryByText(/Oferta/)).toBeNull();
  });

  it("promo inválida/negativa cai no regular; preço inválido não derruba o card", () => {
    const { rerender } = render(
      <ProductCard product={{ ...base, promotional_price: -5 }} />,
    );
    expect(screen.getByText(/25,00/)).toBeTruthy();
    expect(screen.queryByText(/Oferta/)).toBeNull();

    rerender(
      <ProductCard
        product={{ ...base, price: Number.NaN, promotional_price: Number.NaN }}
      />,
    );
    expect(screen.getByText("Bolo de cenoura")).toBeTruthy();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("juiz SSOT resolve igual para catálogo e detalhe", () => {
    expect(resolveProductPrice(25, 0)).toEqual({
      regularPrice: 25,
      promotionalPrice: 0,
      displayPrice: 0,
    });
    expect(resolveProductPrice(25, 25).promotionalPrice).toBeNull();
    expect(resolveProductPrice(25, 30).displayPrice).toBe(25);
    expect(resolveProductPrice(Number.NaN, 10).displayPrice).toBe(10);
    expect(resolveProductPrice(-1, undefined).displayPrice).toBeNull();
    expect(resolveProductPrice(25, Number.POSITIVE_INFINITY).displayPrice).toBe(25);
  });
});
