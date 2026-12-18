import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProductCard } from "./ProductCard";
import type { Product } from "../../sections/types";

function product(overrides: Partial<Product>): Product {
  return {
    id: "p1",
    name: "Corte",
    price: 10,
    category: "Serviços",
    ...overrides,
  };
}

describe("ProductCard da landing — Oferta só com desconto provado (onda 348A)", () => {
  it("promocional igual/maior/negativo/infinito não sela Oferta nem sobe o preço", () => {
    for (const promotional_price of [10, 15, -5, Number.POSITIVE_INFINITY]) {
      const { unmount } = render(
        <ProductCard product={product({ promotional_price })} />,
      );
      expect(screen.queryByText(/Oferta/)).toBeNull();
      expect(screen.getByText(/R\$\W10,00/)).toBeTruthy();
      expect(screen.queryByText(/R\$\W15,00/)).toBeNull();
      unmount();
    }
  });

  it("promocional zero com regular válido é oferta gratuita provada", () => {
    render(<ProductCard product={product({ promotional_price: 0 })} />);
    expect(screen.getByText(/Oferta/)).toBeTruthy();
    expect(screen.getByText(/R\$\W0,00/)).toBeTruthy();
    expect(screen.getByText(/R\$\W10,00/)).toBeTruthy();
  });

  it("desconto válido segue com Oferta e regular riscado", () => {
    render(<ProductCard product={product({ promotional_price: 7 })} />);
    expect(screen.getByText(/Oferta/)).toBeTruthy();
    expect(screen.getByText(/R\$\W7,00/)).toBeTruthy();
    expect(screen.getByText(/R\$\W10,00/)).toBeTruthy();
  });

  it("regular inválido com promocional válido mostra o preço provado sem selar desconto", () => {
    for (const price of [Number.NaN, -5, Number.POSITIVE_INFINITY]) {
      const { unmount } = render(
        <ProductCard product={product({ price, promotional_price: 7 })} />,
      );
      expect(screen.queryByText(/Oferta/)).toBeNull();
      expect(screen.getByText(/R\$\W7,00/)).toBeTruthy();
      unmount();
    }
  });

  it("sem nenhum preço provado declara Consultar preço, sem quebrar", () => {
    for (const price of [Number.NaN, -5, Number.POSITIVE_INFINITY]) {
      const { unmount } = render(
        <ProductCard
          product={product({ price, promotional_price: Number.NaN })}
        />,
      );
      expect(screen.queryByText(/Oferta/)).toBeNull();
      expect(screen.getByText(/Consultar preço/)).toBeTruthy();
      unmount();
    }
  });
});
