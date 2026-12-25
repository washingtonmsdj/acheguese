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

function atendimentoFactText(): string {
  const fact = screen.getByText("Atendimento").closest("span");
  return fact?.textContent ?? "";
}

describe("modos de atendimento no detalhe público (onda 348A)", () => {
  it("ausência de modos não inventa atendimento presencial", () => {
    renderDetail(undefined);
    expect(atendimentoFactText()).toContain("Consulte a empresa");
    expect(screen.queryByText(/Presencial/)).toBeNull();
  });

  it("lista vazia declarada não vira fato em branco nem presencial", () => {
    renderDetail([]);
    expect(atendimentoFactText()).toContain("Consulte a empresa");
    expect(screen.queryByText(/Presencial/)).toBeNull();
  });

  it("só modo provado do catálogo vira rótulo canônico, sem duplicar", () => {
    renderDetail(["voo_livre", "consumo_local", "Consumo no Local", "delivery"]);
    expect(atendimentoFactText()).toContain("Consumo no Local, Delivery");
    expect(screen.queryByText(/Voo/)).toBeNull();
  });

  it("modo presencial provado exibe o rótulo do catálogo", () => {
    renderDetail(["presencial"]);
    expect(atendimentoFactText()).toContain("Atendimento Presencial");
  });
});
