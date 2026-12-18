import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { TerritoryBusinessDetail } from "./TerritoryBusinessDetail";

const baseProps = {
  business: {
    id: "biz-1",
    name: "Loja Teste",
    category: "comercio",
    description: "Loja de teste",
  },
  institutional: {
    photos: [],
    rating: 0,
    reviewCount: 0,
    addressText: null,
    locationText: "Centro",
    phone: null,
    whatsapp: null,
    website: null,
  },
  products: [],
  nearbyBusinesses: [],
  openStatus: { open: null, todayHours: null },
  territoryName: "Centro",
  territoryUrl: "/ba/salvador/centro",
  businessDirectoryUrl: "/ba/salvador/centro/empresas",
  isFavorite: false,
  isRecommended: false,
  recommendationLoading: false,
  onToggleFavorite: vi.fn(),
  onToggleRecommendation: vi.fn(),
  onShare: vi.fn(),
} as never;

function renderDetail(extra: Record<string, unknown> = {}) {
  return render(
    <MemoryRouter>
      <TerritoryBusinessDetail {...baseProps} {...(extra as never)} />
    </MemoryRouter>,
  );
}

describe("TerritoryBusinessDetail — catálogo: erro ≠ vazio (onda 351A)", () => {
  it("erro sem produtos mostra banner com retry, nunca 'Catálogo em atualização'", () => {
    const onRetryProducts = vi.fn();
    renderDetail({ productsError: true, onRetryProducts });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar o catálogo",
    );
    expect(screen.queryByText("Catálogo em atualização")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetryProducts).toHaveBeenCalledTimes(1);
  });

  it("erro com produtos em cache mantém os produtos e avisa com retry", () => {
    renderDetail({
      productsError: true,
      onRetryProducts: vi.fn(),
      products: [
        { id: "p1", name: "Produto Real", price: 10, category: "Geral", active: true },
      ],
    });

    expect(screen.getByText("Produto Real")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível atualizar o catálogo",
    );
  });

  it("carregando sem produtos não afirma catálogo vazio", () => {
    renderDetail({ productsLoading: true });

    expect(screen.getByText("Carregando catálogo…")).toBeInTheDocument();
    expect(screen.queryByText("Catálogo em atualização")).not.toBeInTheDocument();
  });

  it("vazio provado (sem erro, sem loading) mantém o estado vazio honesto", () => {
    renderDetail();

    expect(screen.getByText("Catálogo em atualização")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
