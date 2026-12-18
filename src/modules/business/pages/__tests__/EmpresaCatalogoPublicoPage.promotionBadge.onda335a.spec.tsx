import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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

vi.mock("@/core/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({ navigateToBusiness: vi.fn() }),
}));

vi.mock("@/core/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ list: "/empresas" }),
}));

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

function product(overrides: Record<string, unknown>) {
  return {
    id: "p1",
    name: "Item",
    description: null,
    price: 50,
    image_url: null,
    category: "geral",
    active: true,
    featured: false,
    promotion: true,
    promotional_price: null,
    ...overrides,
  };
}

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
  mocks.getBusinessById.mockResolvedValue(business);
});

describe("catálogo público — selo Promoção exige desconto em vigor (onda335a)", () => {
  it("repassa promotional_price: selo só no item com desconto válido", async () => {
    mocks.getProductsPage.mockResolvedValue([
      product({
        id: "promo",
        name: "Com desconto",
        promotional_price: 39.9,
      }),
      product({ id: "flag-only", name: "Só flag", promotional_price: null }),
      product({
        id: "fake",
        name: "Desconto falso",
        promotional_price: 80,
      }),
    ]);

    renderCatalog();

    expect(await screen.findByText("Com desconto")).toBeTruthy();
    expect(screen.getByText("Só flag")).toBeTruthy();
    expect(screen.getByText("Desconto falso")).toBeTruthy();
    // Um único selo: o do desconto em vigor. Flag sozinha ou promocional
    // acima do regular não anunciam promoção ao visitante.
    expect(screen.queryAllByText("Promoção")).toHaveLength(1);
  });
});
