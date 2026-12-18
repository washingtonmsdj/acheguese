import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import type {
  BusinessExtended,
  NearbyBusiness,
} from "@/modules/business/company/sections/types";
import { TerritoryBusinessDetail } from "../TerritoryBusinessDetail";

function renderDetail({
  rating,
  reviewCount,
  businessRating = 4.9,
  businessReviewCount = 30,
  nearbyBusinesses = [],
}: {
  rating: number;
  reviewCount: number;
  businessRating?: number;
  businessReviewCount?: number;
  nearbyBusinesses?: NearbyBusiness[];
}) {
  const business = {
    id: "biz-1",
    name: "Padaria Sol",
    category: "alimentacao",
    description: "Pão quente todos os dias.",
    rating: businessRating,
    total_reviews: businessReviewCount,
    tem_delivery: false,
    aceita_cartao: true,
    aceita_pix: true,
  } as unknown as BusinessExtended;
  const institutional = {
    name: business.name,
    description: business.description,
    category: "alimentacao",
    photos: [],
    addressText: null,
    locationText: null,
    openStatus: { open: null, todayHours: null },
    rating,
    reviewCount,
    business,
  } as unknown as PublicSnapshotInstitutional;

  return render(
    <MemoryRouter>
      <TerritoryBusinessDetail
        business={business}
        institutional={institutional}
        products={[]}
        nearbyBusinesses={nearbyBusinesses}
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

describe("TerritoryBusinessDetail — nota pública honesta (onda 297A)", () => {
  it("sem avaliações não inventa 0.0 nem mistura rating stale do business", () => {
    const { container } = renderDetail({ rating: 0, reviewCount: 0 });
    expect(container.textContent).not.toContain("0.0");
    expect(container.textContent).not.toContain("4.9");
    expect(screen.getAllByText("Sem avaliações").length).toBeGreaterThan(0);
    expect(screen.getByText("Ainda não há avaliações")).toBeTruthy();
  });

  it("rating sem contagem provada não vira nota exibida", () => {
    const { container } = renderDetail({ rating: 4.8, reviewCount: 0 });
    expect(container.textContent).not.toContain("4.8");
    expect(screen.getAllByText("Sem avaliações").length).toBeGreaterThan(0);
  });

  it("contagem provada sem rating válido mostra contagem, nunca 0.0", () => {
    const { container } = renderDetail({ rating: 0, reviewCount: 12 });
    expect(container.textContent).not.toContain("0.0");
    expect(container.textContent).toContain("(12 avaliações)");
    expect(screen.queryByText("Ainda não há avaliações")).toBeNull();
  });

  it("par provado exibe nota e contagem, com singular correto", () => {
    const { container } = renderDetail({ rating: 4.6, reviewCount: 1 });
    expect(container.textContent).toContain("4.6");
    expect(container.textContent).toContain("(1 avaliação)");
    expect(container.textContent).not.toContain("(1 avaliações)");
  });

  it("relacionada sem nota não exibe estrela 0.0; com nota exibe", () => {
    const { container } = renderDetail({
      rating: 0,
      reviewCount: 0,
      nearbyBusinesses: [
        { id: "n1", name: "Sem Nota", category: "Loja", rating: 0 },
        { id: "n2", name: "Com Nota", category: "Loja", rating: 4.2 },
      ],
    });
    expect(container.textContent).not.toContain("★ 0.0");
    expect(container.textContent).toContain("★ 4.2");
  });
});
