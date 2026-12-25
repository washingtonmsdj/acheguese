import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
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

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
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

const products = [
  {
    id: "p1",
    name: "Suco de açaí",
    description: "Copo de 500 ml",
    price: 18,
    image_url: null,
    category: "Bebidas",
    active: true,
    featured: true,
    promotion: false,
  },
  {
    id: "p2",
    name: "Coxinha",
    description: null,
    price: 9,
    image_url: null,
    category: "Lanches",
    active: true,
    featured: false,
    promotion: false,
  },
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/empresas/biz-1/catalogo"]}>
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
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  mocks.getBusinessById.mockResolvedValue(business);
  mocks.getProductsPage.mockResolvedValue(products);
});

describe("catálogo público — estado acessível (onda338a)", () => {
  it("busca tem rótulo e categoria selecionada é anunciada, não só colorida", async () => {
    renderPage();

    expect(
      await screen.findByRole("searchbox", { name: "Buscar no catálogo" }),
    ).toBeTruthy();
    const group = screen.getByRole("group", {
      name: "Filtrar por categoria",
    });
    expect(group).toBeTruthy();

    const todas = screen.getByRole("button", { name: "Todas" });
    const bebidas = screen.getByRole("button", { name: "Bebidas" });
    expect(todas.getAttribute("aria-pressed")).toBe("true");
    expect(bebidas.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(bebidas);

    expect(bebidas.getAttribute("aria-pressed")).toBe("true");
    expect(todas.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Suco de açaí")).toBeTruthy();
    expect(screen.queryByText("Coxinha")).toBeNull();
  });

  it("destaque do produto existe em texto e o nome é título navegável", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Suco de açaí" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Coxinha" })).toBeTruthy();
    // Só o item em destaque anuncia "Destaque" (antes era só o ícone de estrela).
    expect(screen.getAllByText("Destaque")).toHaveLength(1);
  });

  it("busca sem resultado e carregamento inicial são anunciados como status", async () => {
    let resolveProducts: (value: typeof products) => void = () => {};
    mocks.getProductsPage.mockReturnValue(
      new Promise((resolve) => {
        resolveProducts = resolve;
      }),
    );
    renderPage();

    expect(
      await screen.findByRole("status", {
        name: "Carregando itens do catálogo",
      }),
    ).toBeTruthy();

    resolveProducts(products);
    const search = await screen.findByRole("searchbox", {
      name: "Buscar no catálogo",
    });
    fireEvent.change(search, { target: { value: "pizza" } });

    const empty = await screen.findByRole("status");
    expect(empty.textContent).toContain("Nenhum item encontrado");
  });
});
