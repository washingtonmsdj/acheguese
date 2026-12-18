import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import type { BusinessExtended } from "@/modules/business/company/sections/types";
import { TerritoryBusinessDetail } from "../TerritoryBusinessDetail";

interface DetailStateProps {
  isFavorite: boolean | null;
  isRecommended: boolean | null;
  favoriteLoading?: boolean;
  recommendationLoading?: boolean;
  onToggleFavorite?: () => void;
  onToggleRecommendation?: () => void;
}

function renderDetail(props: DetailStateProps) {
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
        products={[]}
        nearbyBusinesses={[]}
        openStatus={{ open: null, todayHours: null }}
        territoryName="Centro"
        territoryUrl="/ba/salvador/centro"
        businessDirectoryUrl="/ba/salvador/centro/empresas"
        isFavorite={props.isFavorite}
        isRecommended={props.isRecommended}
        favoriteLoading={props.favoriteLoading ?? false}
        recommendationLoading={props.recommendationLoading ?? false}
        onToggleFavorite={props.onToggleFavorite ?? vi.fn()}
        onToggleRecommendation={props.onToggleRecommendation ?? vi.fn()}
        onShare={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe("TerritoryBusinessDetail — favorito/recomendação tri-estado (onda 313A)", () => {
  it("estado desconhecido (null) não afirma 'Salvar'/'Recomendar' nem aria-pressed", () => {
    const onToggleFavorite = vi.fn();
    const onToggleRecommendation = vi.fn();
    renderDetail({
      isFavorite: null,
      isRecommended: null,
      onToggleFavorite,
      onToggleRecommendation,
    });

    const favorite = screen.getByRole("button", { name: /favorito/i });
    const recommendation = screen.getByRole("button", { name: /recomendação/i });

    expect(favorite.textContent).toContain("Favorito");
    expect(favorite.textContent).not.toContain("Salvar");
    expect(favorite.textContent).not.toContain("Salvo");
    expect(favorite.getAttribute("aria-pressed")).toBeNull();
    expect(favorite.getAttribute("aria-label")).toMatch(/indisponível/i);

    expect(recommendation.textContent).toContain("Recomendação");
    expect(recommendation.textContent).not.toContain("Recomendar");
    expect(recommendation.textContent).not.toContain("Recomendado");
    expect(recommendation.getAttribute("aria-pressed")).toBeNull();
    expect(recommendation.getAttribute("aria-label")).toMatch(/indisponível/i);

    // Desconhecido não é beco sem saída: o clique segue para o hook, que
    // falha fechado e refaz a leitura (294A/300A) em vez de gravar às cegas.
    fireEvent.click(favorite);
    fireEvent.click(recommendation);
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    expect(onToggleRecommendation).toHaveBeenCalledTimes(1);
  });

  it("estado provado true exibe Salvo/Recomendado com aria-pressed=true", () => {
    renderDetail({ isFavorite: true, isRecommended: true });

    const favorite = screen.getByRole("button", { name: /salvo/i });
    const recommendation = screen.getByRole("button", { name: /recomendado/i });
    expect(favorite.getAttribute("aria-pressed")).toBe("true");
    expect(recommendation.getAttribute("aria-pressed")).toBe("true");
  });

  it("estado provado false exibe Salvar/Recomendar com aria-pressed=false", () => {
    renderDetail({ isFavorite: false, isRecommended: false });

    const favorite = screen.getByRole("button", { name: /salvar/i });
    const recommendation = screen.getByRole("button", { name: /recomendar/i });
    expect(favorite.getAttribute("aria-pressed")).toBe("false");
    expect(recommendation.getAttribute("aria-pressed")).toBe("false");
  });

  it("favoriteLoading desabilita o botão de favorito (sem toggle duplo)", () => {
    renderDetail({ isFavorite: false, isRecommended: false, favoriteLoading: true });

    const favorite = screen.getByRole("button", { name: /salvar/i });
    expect((favorite as HTMLButtonElement).disabled).toBe(true);
  });
});
