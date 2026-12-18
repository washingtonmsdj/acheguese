import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useParams: () => ({ id: "biz-1" }),
    useNavigate: () => vi.fn(),
    useSearchParams: () => [new URLSearchParams(), vi.fn()],
  };
});

vi.mock("@/core/business", () => ({
  BusinessService: {
    getBusinessById: mocks.getBusinessById,
    getProductsPage: mocks.getProductsPage,
  },
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessNotFoundError: class BusinessNotFoundError extends Error {
    constructor() {
      super("Empresa não encontrada");
      this.name = "BusinessNotFoundError";
    }
  },
}));

vi.mock("@/modules/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({ navigateToBusiness: vi.fn() }),
}));

vi.mock("@/modules/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ list: "/empresas" }),
}));

import { BusinessNotFoundError } from "@/core/business/services/BusinessService";
import { ProductCard } from "@/modules/business/company/components/cards/ProductCard";
import { TerritoryBusinessDetail } from "@/modules/business/company/pages/TerritoryBusinessDetail";
import EmpresaCatalogoPublicoPage from "../EmpresaCatalogoPublicoPage";

const business = {
  id: "biz-1",
  name: "Loja Central",
  category: "varejo",
  status: "active",
  logo_url: null,
  banner_url: null,
  description: "Loja do bairro",
  slug: "loja-central",
  is_premium: false,
  location: { name: "Pituba" },
};

function renderCatalog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <EmpresaCatalogoPublicoPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});

describe("catálogo público — descrição/foto e erro≠vazio", () => {
  it("mostra descrição e foto do item no catálogo público", async () => {
    mocks.getBusinessById.mockResolvedValue(business);
    mocks.getProductsPage.mockResolvedValue([
      {
        id: "p1",
        name: "Bolo de cenoura",
        description: "Com cobertura de chocolate",
        price: 0,
        image_url: "https://example.com/bolo.jpg",
        category: "doces",
        active: true,
        featured: false,
        promotion: false,
      },
    ]);

    renderCatalog();

    expect(await screen.findByText("Bolo de cenoura")).toBeTruthy();
    expect(screen.getByText("Com cobertura de chocolate")).toBeTruthy();
    expect(screen.getByAltText("Bolo de cenoura")).toBeTruthy();
  });

  it("falha ao buscar itens não vira 'nenhum item encontrado'", async () => {
    mocks.getBusinessById.mockResolvedValue(business);
    mocks.getProductsPage.mockRejectedValue(new Error("PostgREST indisponível"));

    renderCatalog();

    expect(
      await screen.findByText("Não foi possível carregar os itens"),
    ).toBeTruthy();
    expect(screen.queryByText(/Nenhum item encontrado/)).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  });

  it("falha ao buscar a empresa não vira 'catálogo indisponível'", async () => {
    mocks.getBusinessById.mockRejectedValue(new Error("rede caiu"));
    mocks.getProductsPage.mockResolvedValue([]);

    renderCatalog();

    expect(
      await screen.findByText("Não foi possível carregar o catálogo"),
    ).toBeTruthy();
    expect(screen.queryByText("Catálogo indisponível")).toBeNull();
  });

  it("empresa inexistente continua indisponível, sem erro", async () => {
    mocks.getBusinessById.mockRejectedValue(new BusinessNotFoundError());
    mocks.getProductsPage.mockResolvedValue([]);

    renderCatalog();

    expect(await screen.findByText("Catálogo indisponível")).toBeTruthy();
    expect(
      screen.queryByText("Não foi possível carregar o catálogo"),
    ).toBeNull();
  });

  it("ProductCard público mostra a descrição do item", () => {
    render(
      <ProductCard
        product={{
          id: "p1",
          name: "Bolo de cenoura",
          description: "Com cobertura de chocolate",
          price: 25,
          category: "doces",
          image_url: "https://example.com/bolo.jpg",
        }}
      />,
    );

    expect(screen.getByText("Com cobertura de chocolate")).toBeTruthy();
    expect(screen.getByAltText("Bolo de cenoura")).toBeTruthy();
  });

  it("detalhe público mostra descrição; erro de produtos ≠ catálogo vazio", async () => {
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

    const { rerender } = render(
      <MemoryRouter>
        <TerritoryBusinessDetail
          {...(props as never)}
          products={[
            {
              id: "p1",
              name: "Bolo de cenoura",
              description: "Com cobertura de chocolate",
              price: 25,
              category: "doces",
              image_url: "https://example.com/bolo.jpg",
              active: true,
            },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Com cobertura de chocolate")).toBeTruthy();

    rerender(
      <MemoryRouter>
        <TerritoryBusinessDetail
          {...(props as never)}
          products={[]}
          productsError
          onRetryProducts={vi.fn()}
        />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(
        screen.getByText("Não foi possível carregar o catálogo"),
      ).toBeTruthy(),
    );
    expect(screen.queryByText("Catálogo em atualização")).toBeNull();
  });
});
