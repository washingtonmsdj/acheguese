import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { TerritoryBusinessDetail } from "../TerritoryBusinessDetail";

const props = {
  business: {
    id: "biz-1",
    profile_id: "biz-1",
    name: "Loja Central",
    description: "Loja do bairro",
    category: "varejo",
    rating: 0,
    total_reviews: 0,
    tem_delivery: false,
    aceita_cartao: false,
    aceita_pix: false,
  },
  institutional: {
    name: "Loja Central",
    description: "Loja do bairro",
    category: "varejo",
    photos: [],
    addressText: null,
    locationText: null,
    openStatus: { open: null, todayHours: null },
    rating: 0,
    reviewCount: 0,
    business: {},
  },
  nearbyBusinesses: [],
  openStatus: { open: null, todayHours: null },
  territoryName: "Pituba",
  territoryUrl: "/ba/salvador/pituba",
  businessDirectoryUrl: "/empresas",
  isFavorite: false,
  isRecommended: false,
  recommendationLoading: false,
  onToggleFavorite: vi.fn(),
  onToggleRecommendation: vi.fn(),
  onShare: vi.fn(),
};

function product(index: number, active = true) {
  return {
    id: `p${index}`,
    name: `Item ${index}`,
    description: null,
    price: 10,
    category: "geral",
    image_url: null,
    active,
  };
}

describe("detalhe público — catálogo loading/corte (onda303a)", () => {
  it("loading não afirma catálogo em atualização", () => {
    render(
      <MemoryRouter>
        <TerritoryBusinessDetail
          {...(props as never)}
          products={[]}
          productsLoading
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Carregando catálogo",
    );
    expect(screen.queryByText("Catálogo em atualização")).toBeNull();
  });

  it("vazio assentado continua catálogo em atualização", () => {
    render(
      <MemoryRouter>
        <TerritoryBusinessDetail {...(props as never)} products={[]} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Catálogo em atualização")).toBeTruthy();
    expect(screen.queryByText(/Carregando catálogo/)).toBeNull();
  });

  it("corte em 6 declara o total de ativos (inativos fora da conta)", () => {
    const products = [
      ...Array.from({ length: 8 }, (_, i) => product(i + 1)),
      product(99, false),
    ];
    const { container } = render(
      <MemoryRouter>
        <TerritoryBusinessDetail {...(props as never)} products={products} />
      </MemoryRouter>,
    );
    expect(container.querySelectorAll(".bd-product-grid article")).toHaveLength(6);
    expect(screen.getByText("Mostrando 6 de 8 itens do catálogo.")).toBeTruthy();
  });

  it("6 ou menos ativos não alega corte", () => {
    render(
      <MemoryRouter>
        <TerritoryBusinessDetail
          {...(props as never)}
          products={Array.from({ length: 6 }, (_, i) => product(i + 1))}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Mostrando 6 de/)).toBeNull();
  });
});
