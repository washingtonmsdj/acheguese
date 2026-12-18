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

vi.mock("@/modules/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({ navigateToBusiness: vi.fn() }),
}));

vi.mock("@/modules/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ list: "/empresas" }),
}));

import { mapProductRecordToProduct } from "@/core/business/services/business.mappers";
import EmpresaCatalogoPublicoPage from "@/modules/business/pages/EmpresaCatalogoPublicoPage";
import CatalogProductCard from "../CatalogProductCard";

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

const base = {
  id: "p1",
  name: "Bolo de cenoura",
  description: null,
  price: 25,
  image_url: null,
  category: "doces",
  featured: false,
  promotion: true,
};

describe("catálogo público — preço promocional (onda287a)", () => {
  it("mostra o promocional e risca o regular, não cobra o cheio com selo Promoção", () => {
    render(<CatalogProductCard product={{ ...base, promotional_price: 19.9 }} />);

    expect(screen.getByText(/19,90/)).toBeTruthy();
    const regular = screen.getByText(/25,00/);
    expect(regular.className).toContain("line-through");
  });

  it("promocional 0 é grátis válido, não ausência de oferta", () => {
    render(<CatalogProductCard product={{ ...base, promotional_price: 0 }} />);

    expect(screen.getByText(/0,00/)).toBeTruthy();
    expect(screen.getByText(/25,00/).className).toContain("line-through");
  });

  it("promocional >= regular não anuncia desconto falso nem eleva o preço", () => {
    render(<CatalogProductCard product={{ ...base, promotional_price: 30 }} />);

    expect(screen.getByText(/25,00/)).toBeTruthy();
    expect(screen.queryByText(/30,00/)).toBeNull();
  });

  it("sem promocional válido mantém só o regular; NaN não derruba o card", () => {
    const { rerender } = render(
      <CatalogProductCard product={{ ...base, promotional_price: null }} />,
    );
    expect(screen.getByText(/25,00/)).toBeTruthy();

    rerender(
      <CatalogProductCard
        product={{ ...base, price: Number.NaN, promotional_price: Number.NaN }}
      />,
    );
    expect(screen.getByText("Bolo de cenoura")).toBeTruthy();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("mapper preserva preco_promocional 0 e descarta inválido", () => {
    const record = {
      id: "p1",
      profile_id: "biz-1",
      nome: "Bolo de cenoura",
      preco: 25,
      ativo: true,
      destaque: false,
      promocao: true,
      created_at: "2026-12-18T00:00:00.000Z",
    };

    expect(
      mapProductRecordToProduct({ ...record, preco_promocional: 0 })
        .promotional_price,
    ).toBe(0);
    expect(
      mapProductRecordToProduct({ ...record, preco_promocional: 19.9 })
        .promotional_price,
    ).toBe(19.9);
    expect(
      mapProductRecordToProduct({ ...record, preco_promocional: -5 })
        .promotional_price,
    ).toBeUndefined();
    expect(mapProductRecordToProduct(record).promotional_price).toBeUndefined();
  });

  it("página pública repassa promotional_price do serviço ao card", async () => {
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
    mocks.getProductsPage.mockResolvedValue([
      {
        id: "p1",
        name: "Bolo de cenoura",
        description: null,
        price: 25,
        promotional_price: 19.9,
        image_url: null,
        category: "doces",
        active: true,
        featured: false,
        promotion: true,
      },
    ]);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <EmpresaCatalogoPublicoPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Bolo de cenoura")).toBeTruthy();
    expect(screen.getByText(/19,90/)).toBeTruthy();
    expect(screen.getByText(/25,00/).className).toContain("line-through");
  });
});
