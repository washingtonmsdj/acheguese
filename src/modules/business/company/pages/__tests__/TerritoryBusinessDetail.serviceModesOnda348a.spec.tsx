import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import type { BusinessExtended } from "@/modules/business/company/sections/types";
import { TerritoryBusinessDetail } from "../TerritoryBusinessDetail";

function renderDetail(modosAtendimento: readonly string[] | undefined) {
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
    modos_atendimento: modosAtendimento,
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

function serviceModes(): string[] {
  const heading = screen.queryByRole("heading", { name: "Como atende" });
  return Array.from(heading?.parentElement?.querySelectorAll("li") ?? []).map(
    (item) => item.textContent ?? "",
  );
}

describe("modos de atendimento no detalhe público (onda 348A)", () => {
  it.each([[undefined], [[]]])("sem modo declarado (%j) não inventa atendimento", (modes) => {
    renderDetail(modes);
    expect(serviceModes()).toEqual([]);
    expect(screen.queryByText(/Presencial/)).toBeNull();
  });

  it("só modo provado do catálogo vira rótulo canônico, sem duplicar", () => {
    renderDetail(["voo_livre", "consumo_local", "Consumo no Local", "delivery"]);
    expect(serviceModes()).toEqual(["Consumo no Local", "Delivery"]);
  });

  it("modo presencial provado exibe o rótulo do catálogo", () => {
    renderDetail(["presencial"]);
    expect(serviceModes()).toEqual(["Atendimento Presencial"]);
  });
});
