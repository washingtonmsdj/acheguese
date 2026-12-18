import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CatalogProductCard from "@/shared/components/catalogo/CatalogProductCard";
import { catalogPriceLabel } from "@/shared/components/catalogo/catalogPrice";

const base = {
  id: "p1",
  name: "Corte de cabelo",
  description: null,
  image_url: null,
  category: "beleza",
  featured: false,
  promotion: false,
};

describe("onda313a — rótulo de preço do catálogo público = semântica do gestor", () => {
  it("preço ausente (null) mostra 'Consultar preço', não vazio", () => {
    render(<CatalogProductCard product={{ ...base, price: null }} />);
    expect(screen.getByText("Consultar preço")).toBeTruthy();
  });

  it("preço zero mostra 'Gratuito', não R$ 0,00", () => {
    render(<CatalogProductCard product={{ ...base, price: 0 }} />);
    expect(screen.getByText("Gratuito")).toBeTruthy();
    expect(screen.queryByText(/0,00/)).toBeNull();
  });

  it("preço válido continua formatado em BRL", () => {
    render(<CatalogProductCard product={{ ...base, price: 25.5 }} />);
    expect(screen.getByText(/25,50/)).toBeTruthy();
  });

  it("preço inválido (NaN/negativo) não derruba o card nem vira grátis", () => {
    render(<CatalogProductCard product={{ ...base, price: Number.NaN }} />);
    expect(screen.getByText("Consultar preço")).toBeTruthy();
    expect(screen.queryByText("Gratuito")).toBeNull();
  });

  it("SSOT catalogPriceLabel cobre null/undefined/inválido/zero/válido", () => {
    expect(catalogPriceLabel(null)).toBe("Consultar preço");
    expect(catalogPriceLabel(undefined)).toBe("Consultar preço");
    expect(catalogPriceLabel(-5)).toBe("Consultar preço");
    expect(catalogPriceLabel(Number.POSITIVE_INFINITY)).toBe(
      "Consultar preço",
    );
    expect(catalogPriceLabel(0)).toBe("Gratuito");
    expect(catalogPriceLabel(10)).toMatch(/10,00/);
  });
});
