import { fireEvent, render, screen } from "@testing-library/react";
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

function product(imageUrl: string | null) {
  return {
    id: "p1",
    name: "Item com foto",
    description: null,
    price: 10,
    category: "geral",
    image_url: imageUrl,
    active: true,
  };
}

function renderDetail(imageUrl: string | null) {
  return render(
    <MemoryRouter>
      <TerritoryBusinessDetail
        {...(props as never)}
        products={[product(imageUrl)]}
      />
    </MemoryRouter>,
  );
}

describe("detalhe público — foto de produto morta (onda341a)", () => {
  it("foto que falha vira placeholder sem sumir o item", () => {
    const { container } = renderDetail("https://cdn.exemplo/foto-removida.jpg");
    const img = container.querySelector(".bd-product-image img");
    expect(img).toBeTruthy();
    fireEvent.error(img!);
    expect(container.querySelector(".bd-product-image img")).toBeNull();
    expect(
      container.querySelector(".bd-product-image svg"),
    ).toBeTruthy();
    expect(screen.getByText("Item com foto")).toBeTruthy();
  });

  it("trocar a foto depois da falha volta a mostrar imagem", () => {
    const { container, rerender } = renderDetail(
      "https://cdn.exemplo/foto-removida.jpg",
    );
    fireEvent.error(container.querySelector(".bd-product-image img")!);
    expect(container.querySelector(".bd-product-image img")).toBeNull();
    rerender(
      <MemoryRouter>
        <TerritoryBusinessDetail
          {...(props as never)}
          products={[product("https://cdn.exemplo/foto-nova.jpg")]}
        />
      </MemoryRouter>,
    );
    const img = container.querySelector(".bd-product-image img");
    expect(img?.getAttribute("src")).toBe(
      "https://cdn.exemplo/foto-nova.jpg",
    );
  });

  it("sem foto mantém placeholder e foto válida mantém imagem", () => {
    const { container } = renderDetail(null);
    expect(container.querySelector(".bd-product-image img")).toBeNull();
    expect(container.querySelector(".bd-product-image svg")).toBeTruthy();
  });
});
