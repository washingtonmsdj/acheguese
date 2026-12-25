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
    price: null,
    image_url: null,
    category: "geral",
    active: true,
    featured: false,
    promotion: false,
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

describe("catálogo público — preço zero é gratuito, não ausência (onda314a)", () => {
  it("item com preço 0 mostra o preço gratuito ao visitante", async () => {
    mocks.getProductsPage.mockResolvedValue([
      product({ id: "free", name: "Amostra grátis", price: 0 }),
      product({ id: "ask", name: "Sob encomenda", price: null }),
    ]);

    renderCatalog();

    expect(await screen.findByText("Amostra grátis")).toBeTruthy();
    expect(screen.getByText("Sob encomenda")).toBeTruthy();
    // Zero preservado chega ao card ("R$ 0,00" na base; "Gratuito" com a
    // 313A). Se o mapeamento voltar a virar null, nenhum dos dois aparece
    // para o item gratuito — e o item sem preço nunca vira gratuito.
    expect(screen.getAllByText(/R\$\s*0,00|Gratuito/)).toHaveLength(1);
  });

  it("preço válido continua exibido e preço ausente não vira zero", async () => {
    mocks.getProductsPage.mockResolvedValue([
      product({ id: "paid", name: "Bolo de cenoura", price: 25.5 }),
      product({ id: "ask", name: "Sob encomenda", price: null }),
    ]);

    renderCatalog();

    expect(await screen.findByText("Bolo de cenoura")).toBeTruthy();
    expect(screen.getByText(/R\$\s*25,50/)).toBeTruthy();
    expect(screen.queryByText(/R\$\s*0,00|Gratuito/)).toBeNull();
  });
});
