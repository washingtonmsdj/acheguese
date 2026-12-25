import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { mapProductRow } from "@/core/business/services/businessCatalogService";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import { ProductCard } from "@/modules/business/company/components/cards/ProductCard";
import type {
  BusinessExtended,
  Product,
} from "@/modules/business/company/sections/types";
import { TerritoryBusinessDetail } from "../TerritoryBusinessDetail";

function product(overrides: Partial<Product>): Product {
  return {
    id: "prod-1",
    name: "Bolo de cenoura",
    price: 20,
    category: "Doces",
    active: true,
    ...overrides,
  };
}

function renderDetail(products: Product[]) {
  const business = {
    id: "biz-1",
    name: "Padaria Sol",
    category: "alimentacao",
    description: "Pão quente todos os dias.",
    rating: 0,
    total_reviews: 0,
    tem_delivery: false,
    aceita_cartao: false,
    aceita_pix: false,
  } as unknown as BusinessExtended;
  const institutional = {
    name: business.name,
    description: business.description,
    category: "alimentacao",
    photos: [],
    addressText: null,
    locationText: null,
    openStatus: { open: null, todayHours: null },
    rating: 0,
    reviewCount: 0,
    business,
  } as unknown as PublicSnapshotInstitutional;

  return render(
    <MemoryRouter>
      <TerritoryBusinessDetail
        business={business}
        institutional={institutional}
        products={products}
        nearbyBusinesses={[]}
        openStatus={{ open: null, todayHours: null }}
        territoryName="Centro"
        territoryUrl="/ba/salvador/centro"
        businessDirectoryUrl="/ba/salvador/centro/empresas"
        isFavorite={false}
        isRecommended={false}
        recommendationLoading={false}
        onToggleFavorite={vi.fn()}
        onToggleRecommendation={vi.fn()}
        onShare={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe("preço de produto no detalhe público (onda 322A)", () => {
  it("preço ausente é 'Consultar preço', nunca R$ 0,00 inventado", () => {
    renderDetail([product({ price: null })]);
    expect(screen.getByText("Consultar preço")).toBeTruthy();
    expect(screen.queryByText(/0,00/)).toBeNull();
  });

  it("preço zero provado é R$ 0,00", () => {
    renderDetail([product({ price: 0 })]);
    expect(screen.getByText(/0,00/)).toBeTruthy();
  });

  it("promocional maior ou igual ao regular não eleva o preço exibido", () => {
    renderDetail([product({ price: 20, promotional_price: 35 })]);
    expect(screen.getByText(/20,00/)).toBeTruthy();
    expect(screen.queryByText(/35,00/)).toBeNull();
  });

  it("promocional válido menor que o regular é o preço exibido", () => {
    renderDetail([product({ price: 20, promotional_price: 15 })]);
    expect(screen.getByText(/15,00/)).toBeTruthy();
  });

  it("preço inválido não derruba a página nem exibe valor negativo", () => {
    renderDetail([
      product({ id: "a", name: "Item infinito", price: Number.POSITIVE_INFINITY }),
      product({ id: "b", name: "Item negativo", price: -5, promotional_price: -1 }),
    ]);
    expect(screen.getAllByText("Consultar preço")).toHaveLength(2);
    expect(screen.queryByText(/-.*5,00/)).toBeNull();
  });

  it("ProductCard: promocional >= regular não vira 'Oferta' mais cara", () => {
    render(<ProductCard product={product({ price: 20, promotional_price: 20 })} />);
    expect(screen.getByText(/20,00/)).toBeTruthy();
    expect(screen.queryByText("Oferta")).toBeNull();
  });

  it("mapper: preco ausente/inválido vira null; zero continua zero", () => {
    const record = {
      id: "p1",
      profile_id: "biz-1",
      nome: "Bolo",
      ativo: true,
      destaque: false,
      promocao: false,
      created_at: "2026-01-01T00:00:00Z",
    } as Parameters<typeof mapProductRow>[0];
    expect(mapProductRow(record).price).toBeNull();
    expect(mapProductRow({ ...record, preco: 0 }).price).toBe(0);
    expect(mapProductRow({ ...record, preco: -3 }).price).toBeNull();
    expect(
      mapProductRow({ ...record, preco: Number.NaN }).price,
    ).toBeNull();
  });
});
