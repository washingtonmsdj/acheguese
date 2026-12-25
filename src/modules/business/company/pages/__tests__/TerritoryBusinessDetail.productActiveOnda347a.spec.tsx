import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { mapProductRow } from "@/core/business/services/businessCatalogService";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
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

describe("produto ativo no detalhe público (onda 347A)", () => {
  it("só produto com active === true provado é exibido como disponível", () => {
    renderDetail([
      product({ id: "a", name: "Item ativo provado", active: true }),
      product({ id: "b", name: "Item inativo", active: false }),
      product({ id: "c", name: "Item sem prova", active: undefined }),
      product({
        id: "d",
        name: "Item nulo",
        active: null as unknown as boolean,
      }),
    ]);
    expect(screen.getByText("Item ativo provado")).toBeTruthy();
    expect(screen.queryByText("Item inativo")).toBeNull();
    expect(screen.queryByText("Item sem prova")).toBeNull();
    expect(screen.queryByText("Item nulo")).toBeNull();
  });

  it("mapper: ativo desconhecido não vira ativo; true/false preservados", () => {
    const record = {
      id: "p1",
      profile_id: "biz-1",
      nome: "Bolo",
      ativo: true,
      destaque: false,
      promocao: false,
      created_at: "2026-01-01T00:00:00Z",
    } as Parameters<typeof mapProductRow>[0];
    expect(mapProductRow(record).active).toBe(true);
    expect(
      mapProductRow({ ...record, ativo: false }).active,
    ).toBe(false);
    expect(
      mapProductRow({
        ...record,
        ativo: null as unknown as boolean,
      }).active,
    ).toBe(false);
    expect(
      mapProductRow({
        ...record,
        ativo: undefined as unknown as boolean,
      }).active,
    ).toBe(false);
  });
});
