import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
  search: "",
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

import { MemoryRouter, Route, Routes } from "react-router-dom";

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
      <MemoryRouter
        initialEntries={[`/empresas/biz-1/catalogo?${mocks.search}`]}
      >
        <Routes>
          <Route
            path="/empresas/:id/catalogo"
            element={<EmpresaCatalogoPublicoPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.search = "";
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

describe("catálogo público — categoria é uma só apesar de caixa/acento (onda326a)", () => {
  it("variantes de caixa/acento geram um chip e o filtro mostra todos os itens dela", async () => {
    mocks.getProductsPage.mockResolvedValue([
      product({ id: "a", name: "Suco de laranja", category: "Bebidas" }),
      product({ id: "b", name: "Refrigerante", category: "bebidas" }),
      product({ id: "c", name: "Açaí 500ml", category: "Açaí" }),
      product({ id: "d", name: "Açaí 300ml", category: "acai" }),
      product({ id: "e", name: "Pão de queijo", category: "Padaria" }),
    ]);

    renderCatalog();
    expect(await screen.findByText("Suco de laranja")).toBeTruthy();

    const bebidaChips = screen.getAllByRole("button", { name: /^bebidas$/i });
    expect(bebidaChips).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^açaí$|^acai$/i })).toHaveLength(1);

    fireEvent.click(bebidaChips[0]);

    expect(screen.getByText("Suco de laranja")).toBeTruthy();
    expect(screen.getByText("Refrigerante")).toBeTruthy();
    expect(screen.queryByText("Pão de queijo")).toBeNull();
  });

  it("sem categoria não inventa chip; 'Geral' digitado é categoria real (onda 344A)", async () => {
    mocks.getProductsPage.mockResolvedValue([
      product({ id: "a", name: "Item avulso", category: "" }),
      product({ id: "b", name: "Item geral", category: "Geral" }),
    ]);

    renderCatalog();
    expect(await screen.findByText("Item avulso")).toBeTruthy();

    const geralChips = screen.getAllByRole("button", { name: /^geral$/i });
    expect(geralChips).toHaveLength(1);

    fireEvent.click(geralChips[0]);
    expect(screen.queryByText("Item avulso")).toBeNull();
    expect(screen.getByText("Item geral")).toBeTruthy();
  });

  it("URL com categoria em outra caixa resolve para a categoria, não para 'Todas'", async () => {
    mocks.search = "category=BEBIDAS";
    mocks.getProductsPage.mockResolvedValue([
      product({ id: "a", name: "Suco de laranja", category: "bebidas" }),
      product({ id: "e", name: "Pão de queijo", category: "Padaria" }),
    ]);

    renderCatalog();

    expect(await screen.findByText("Suco de laranja")).toBeTruthy();
    expect(screen.queryByText("Pão de queijo")).toBeNull();
  });
});
