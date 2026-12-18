import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { TerritoryBusinessDetail } from "./TerritoryBusinessDetail";

vi.mock("@/core/maps/components/LazyMiniMap", () => ({
  LazyMiniMap: () => null,
}));

function makeProps(id: string, name: string, photos: string[]) {
  return {
    business: {
      id,
      name,
      description: `${name} descricao`,
      category: "mercado",
      subcategoria: null,
      banner_url: null,
      logo_url: null,
      phone: null,
      whatsapp: null,
      business_address: "Rua 1",
      business_city: "Salvador",
      business_state: "BA",
      rating: 0,
      total_reviews: 0,
      aceita_pix: false,
      aceita_cartao: false,
      formas_pagamento: [],
      especialidades: [],
      facilidades: [],
      modos_atendimento: ["presencial"],
      tem_delivery: false,
      location: null,
      address: null,
    },
    institutional: {
      name,
      description: "",
      category: "mercado",
      photos,
      addressText: "Rua 1",
      locationText: "Centro",
      phone: undefined,
      whatsapp: undefined,
      website: undefined,
      openStatus: { open: null, todayHours: null },
      rating: 0,
      reviewCount: 0,
      business: { id },
    },
    products: [],
    nearbyBusinesses: [],
    openStatus: { open: null, todayHours: null },
    territoryName: "Centro",
    territoryUrl: "/centro",
    businessDirectoryUrl: "/centro/empresas",
    isFavorite: false,
    isRecommended: false,
    recommendationLoading: false,
    onToggleFavorite: vi.fn(),
    onToggleRecommendation: vi.fn(),
    onShare: vi.fn(),
  } as never;
}

const photosA = ["a1.jpg", "a2.jpg", "a3.jpg", "a4.jpg", "a5.jpg"];

function renderDetail(props: never) {
  const view = render(
    <MemoryRouter>
      <TerritoryBusinessDetail {...props} />
    </MemoryRouter>,
  );
  return {
    ...view,
    rerenderDetail: (next: never) =>
      view.rerender(
        <MemoryRouter>
          <TerritoryBusinessDetail {...next} />
        </MemoryRouter>,
      ),
  };
}

function openLastPhoto() {
  fireEvent.click(screen.getByLabelText("Ampliar foto 4 de 5"));
  fireEvent.click(screen.getByTestId("business-photo-next"));
  expect(screen.getByTestId("business-photo-counter")).toHaveTextContent("5 / 5");
}

describe("TerritoryBusinessDetail — visualizador de fotos (onda307a)", () => {
  it("trocar de empresa fecha o visualizador da anterior", () => {
    const { rerenderDetail } = renderDetail(
      makeProps("empresa-a", "Empresa A", photosA),
    );
    openLastPhoto();

    rerenderDetail(makeProps("empresa-b", "Empresa B", ["b1.jpg", "b2.jpg"]));

    expect(screen.queryByTestId("business-photo-dialog")).toBeNull();
    expect(screen.queryByTestId("business-photo-counter")).toBeNull();
  });

  it("galeria que encolhe nao inventa contador alem das fotos", () => {
    const { rerenderDetail } = renderDetail(
      makeProps("empresa-a", "Empresa A", photosA),
    );
    openLastPhoto();

    rerenderDetail(makeProps("empresa-a", "Empresa A", ["a1.jpg", "a2.jpg"]));

    expect(screen.getByTestId("business-photo-counter")).toHaveTextContent("2 / 2");
  });

  it("mesma empresa e mesmas fotos mantem o visualizador aberto", () => {
    const { rerenderDetail } = renderDetail(
      makeProps("empresa-a", "Empresa A", photosA),
    );
    openLastPhoto();

    rerenderDetail(makeProps("empresa-a", "Empresa A", photosA));

    expect(screen.getByTestId("business-photo-counter")).toHaveTextContent("5 / 5");
  });
});
