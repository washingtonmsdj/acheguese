import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import EmpresaCatalogoPublicoPage from "../EmpresaCatalogoPublicoPage";
import CatalogProductCard from "@/shared/components/catalogo/CatalogProductCard";

const getProductsPage = vi.fn();
let searchParams = new URLSearchParams();

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "biz-1" }),
  useNavigate: () => vi.fn(),
  useSearchParams: () => [searchParams, vi.fn()],
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: {
      id: "biz-1",
      name: "Loja Teste",
      category: "comercio",
      logo: null,
      capa: null,
      neighborhood: "Centro",
      description: null,
    },
    isLoading: false,
  }),
}));

vi.mock("@/core/business", () => ({
  BusinessService: {
    getBusinessById: vi.fn(),
    getProductsPage: (...args: unknown[]) => getProductsPage(...args),
  },
}));

vi.mock("@/core/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({ navigateToBusiness: vi.fn() }),
}));

vi.mock("@/core/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ list: "/empresas" }),
}));

vi.mock("@/shared/hooks/useInfiniteScroll", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/shared/hooks/useInfiniteScroll")>();
  return {
    ...actual,
    useInfiniteScroll: () => ({ sentinelRef: { current: null } }),
  };
});

function product(id: string, name: string, category: string) {
  return {
    id,
    name,
    description: null,
    price: 10,
    image_url: null,
    category,
    active: true,
    featured: false,
    promotion: false,
  };
}

describe("catálogo público — categoria ausente não vira 'geral' (onda 344A)", () => {
  beforeEach(() => {
    searchParams = new URLSearchParams();
    getProductsPage.mockReset();
  });

  it("sem categoria (vazia ou só espaços) não inventa chip nem rótulo; categoria real é aparada", async () => {
    getProductsPage.mockResolvedValue([
      product("1", "Item sem categoria", ""),
      product("2", "Item espaços", "   "),
      product("3", "Refrigerante", " Bebidas "),
    ]);

    render(<EmpresaCatalogoPublicoPage />);

    expect(await screen.findByText("Item sem categoria")).toBeTruthy();
    expect(screen.getByText("Item espaços")).toBeTruthy();
    expect(screen.getByText("Refrigerante")).toBeTruthy();
    // Nenhum sentinela inventado, nem como chip nem no card.
    expect(screen.queryByText("geral")).toBeNull();
    expect(screen.queryByRole("button", { name: "geral" })).toBeNull();
    // Categoria provada aparece aparada: chip + card.
    expect(screen.getByRole("button", { name: "Bebidas" })).toBeTruthy();
    expect(screen.getAllByText("Bebidas")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Todas" })).toBeTruthy();
  });

  it("deep-link ?category=geral sem categoria real cai em Todas, não filtra tudo", async () => {
    searchParams = new URLSearchParams("category=geral");
    getProductsPage.mockResolvedValue([
      product("1", "Item sem categoria", ""),
      product("3", "Refrigerante", "Bebidas"),
    ]);

    render(<EmpresaCatalogoPublicoPage />);

    expect(await screen.findByText("Item sem categoria")).toBeTruthy();
    expect(screen.getByText("Refrigerante")).toBeTruthy();
  });

  it("'geral' digitado pelo gestor é categoria real: chip existe e filtra", async () => {
    searchParams = new URLSearchParams("category=geral");
    getProductsPage.mockResolvedValue([
      product("1", "Item geral real", "geral"),
      product("3", "Refrigerante", "Bebidas"),
    ]);

    render(<EmpresaCatalogoPublicoPage />);

    expect(await screen.findByText("Item geral real")).toBeTruthy();
    expect(screen.queryByText("Refrigerante")).toBeNull();
    expect(screen.getByRole("button", { name: "geral" })).toBeTruthy();
  });

  it("card sem categoria não renderiza linha de categoria", () => {
    render(
      <CatalogProductCard
        product={{
          id: "1",
          name: "Item sem categoria",
          description: null,
          price: 10,
          image_url: null,
          category: null,
          featured: false,
          promotion: false,
        }}
      />,
    );

    expect(screen.getByText("Item sem categoria")).toBeTruthy();
    expect(screen.queryByText("geral")).toBeNull();
  });
});
