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
  const detail = (extra: Record<string, unknown>) =>
    render(
      <MemoryRouter>
        <TerritoryBusinessDetail {...(props as never)} {...(extra as never)} />
      </MemoryRouter>,
    );

  it("carregando avisa, em vez de parecer vazio", () => {
    detail({ products: [], productsLoading: true });
    expect(screen.getByRole("status").textContent).toContain(
      "Carregando catálogo",
    );
  });

  it("sem produto, a seção não aparece", () => {
    const { container } = detail({ products: [] });
    expect(container.querySelector("#produtos")).toBeNull();
    expect(screen.queryByText(/Carregando catálogo/)).toBeNull();
  });

  it("corte em 12 diz o total de ativos (inativos fora da conta)", () => {
    const { container } = detail({
      products: [
        ...Array.from({ length: 14 }, (_, i) => product(i + 1)),
        product(99, false),
      ],
    });
    expect(container.querySelectorAll(".bd-products > li")).toHaveLength(12);
    expect(screen.getByText("Mostrando 12 de 14 itens.")).toBeTruthy();
  });

  it("12 ou menos ativos não alega corte", () => {
    detail({ products: Array.from({ length: 12 }, (_, i) => product(i + 1)) });
    expect(screen.queryByText(/^Mostrando/)).toBeNull();
  });
});
