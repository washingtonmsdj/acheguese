import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
  getProductCategories: vi.fn(),
  params: new URLSearchParams(),
  setParams: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useParams: () => ({ id: "biz-1" }),
    useNavigate: () => vi.fn(),
    useSearchParams: () => [mocks.params, mocks.setParams],
  };
});

vi.mock("@/core/business", () => ({
  BusinessService: {
    getBusinessById: mocks.getBusinessById,
    getProductsPage: mocks.getProductsPage,
    getProductCategories: mocks.getProductCategories,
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

function product(id: string, name: string, category: string) {
  return {
    id,
    name,
    description: null,
    price: 10,
    promotional_price: null,
    image_url: null,
    category,
    active: true,
    featured: false,
    promotion: false,
  };
}

function renderCatalog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = () => (
    <QueryClientProvider client={client}>
      <EmpresaCatalogoPublicoPage />
    </QueryClientProvider>
  );
  const view = render(tree());
  return { ...view, rerenderCatalog: () => view.rerender(tree()) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.params = new URLSearchParams();
  mocks.setParams.mockImplementation((next: URLSearchParams) => {
    mocks.params = next;
  });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  mocks.getBusinessById.mockResolvedValue(business);
  mocks.getProductCategories.mockResolvedValue(["bebidas", "doces"]);
});

describe("catálogo público — busca/categoria no servidor (onda289a)", () => {
  it("buscar manda o termo ao servidor e acha item fora da 1ª página", async () => {
    mocks.getProductsPage.mockImplementation(
      async (
        _id: string,
        _page: number,
        _size: number,
        filters: { search?: string },
      ) =>
        filters?.search === "brigadeiro"
          ? [product("p9", "Brigadeiro gourmet", "doces")]
          : [product("p1", "Suco de laranja", "bebidas")],
    );
    renderCatalog();
    expect(await screen.findByText("Suco de laranja")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Buscar no catálogo..."), {
      target: { value: "brigadeiro" },
    });

    expect(await screen.findByText("Brigadeiro gourmet")).toBeTruthy();
    expect(mocks.getProductsPage).toHaveBeenCalledWith("biz-1", 0, 20, {
      search: "brigadeiro",
      category: "todas",
    });
    expect(screen.queryByText(/Nenhum item encontrado/)).toBeNull();
  });

  it("chips vêm das categorias do servidor, não dos itens carregados", async () => {
    mocks.getProductsPage.mockResolvedValue([
      product("p1", "Suco de laranja", "bebidas"),
    ]);
    const { rerenderCatalog } = renderCatalog();
    expect(await screen.findByText("Suco de laranja")).toBeTruthy();
    // "doces" não está na página carregada, mas o chip existe.
    const chip = await screen.findByRole("button", { name: "doces" });

    mocks.getProductsPage.mockResolvedValue([
      product("p2", "Bolo de cenoura", "doces"),
    ]);
    fireEvent.click(chip);
    rerenderCatalog();

    expect(await screen.findByText("Bolo de cenoura")).toBeTruthy();
    expect(mocks.getProductsPage).toHaveBeenCalledWith("biz-1", 0, 20, {
      search: "",
      category: "doces",
    });
  });

  it("categoria da URL filtra no servidor mesmo sem chip carregado", async () => {
    mocks.params = new URLSearchParams("category=doces");
    mocks.getProductCategories.mockRejectedValue(new Error("rede caiu"));
    mocks.getProductsPage.mockResolvedValue([
      product("p2", "Bolo de cenoura", "doces"),
    ]);
    renderCatalog();

    expect(await screen.findByText("Bolo de cenoura")).toBeTruthy();
    await waitFor(() =>
      expect(mocks.getProductsPage).toHaveBeenCalledWith("biz-1", 0, 20, {
        search: "",
        category: "doces",
      }),
    );
    // Falha das categorias é declarada, não vira "só Todas" calado.
    expect(
      await screen.findByText("Não foi possível carregar as categorias."),
    ).toBeTruthy();
  });
});
