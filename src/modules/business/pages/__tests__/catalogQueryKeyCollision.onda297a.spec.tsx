import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
  listCatalog: vi.fn(),
  listGallery: vi.fn(),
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

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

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

vi.mock(
  "@/modules/business/dashboard/businessDashboardContext",
  () => ({
    useActiveBusinessDashboardContext: () => ({
      businessId: "biz-1",
      business: { business_data_id: "data-1" },
      publicUrl: null,
    }),
  }),
);

vi.mock("@/core/business/services/businessCatalogService", () => ({
  CATALOG_PRICE_MAX: 99999999.99,
  CATALOG_FIELD_LIMITS: { name: 120, description: 500, category: 80 },
  businessCatalogService: {
    list: mocks.listCatalog,
    save: vi.fn(),
    remove: vi.fn(),
  },
}));

vi.mock("@/core/business/services/BusinessGalleryService", () => ({
  businessGalleryService: { list: mocks.listGallery },
}));

vi.mock(
  "@/modules/business/dashboard/components/BusinessManagementIdentity",
  () => ({
    BusinessManagementIdentity: () => <div>Identidade da empresa</div>,
  }),
);

import BusinessCatalogPage from "@/modules/business/dashboard/pages/BusinessCatalogPage";
import EmpresaCatalogoPublicoPage from "../EmpresaCatalogoPublicoPage";

// Mesmo staleTime de produção (USER, 5 min): dentro da janela, a segunda
// tela lê o cache sem refetch — é aí que a colisão de chave aparece.
function productionClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 1000 * 60 * 5 },
    },
  });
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
  mocks.getBusinessById.mockResolvedValue({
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
  });
  mocks.getProductsPage.mockResolvedValue([]);
  mocks.listCatalog.mockResolvedValue([
    {
      id: "item-1",
      kind: "product",
      name: "Bolo de cenoura",
      description: "",
      price: 25,
      active: true,
      category: "doces",
      image: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ]);
  mocks.listGallery.mockResolvedValue([]);
});

describe("catálogo — chave de cache do gestor × público (onda297a)", () => {
  it("abrir o catálogo público não quebra o catálogo do gestor da mesma empresa", async () => {
    const client = productionClient();
    const publicView = render(
      <QueryClientProvider client={client}>
        <EmpresaCatalogoPublicoPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Loja Central")).toBeTruthy();
    publicView.unmount();

    render(
      <QueryClientProvider client={client}>
        <BusinessCatalogPage />
      </QueryClientProvider>,
    );
    expect(
      (await screen.findAllByText("Bolo de cenoura")).length,
    ).toBeGreaterThan(0);
  });

  it("abrir o catálogo do gestor não quebra o catálogo público da mesma empresa", async () => {
    const client = productionClient();
    const managerView = render(
      <QueryClientProvider client={client}>
        <BusinessCatalogPage />
      </QueryClientProvider>,
    );
    expect(
      (await screen.findAllByText("Bolo de cenoura")).length,
    ).toBeGreaterThan(0);
    managerView.unmount();

    render(
      <QueryClientProvider client={client}>
        <EmpresaCatalogoPublicoPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Loja Central")).toBeTruthy();
  });
});
