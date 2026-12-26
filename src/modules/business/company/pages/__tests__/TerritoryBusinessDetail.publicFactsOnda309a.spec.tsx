import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import type { BusinessExtended } from "@/modules/business/company/sections/types";
import { TerritoryBusinessDetail } from "../TerritoryBusinessDetail";

function renderDetail(businessOverrides: Partial<BusinessExtended> = {}) {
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
    ...businessOverrides,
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

describe("TerritoryBusinessDetail — fatos públicos provados (onda 309A)", () => {
  it("facilidade negada não vira 'Entrada acessível'", () => {
    const { container } = renderDetail({
      facilidades: ["sem acessibilidade", "acesso restrito"],
    });
    expect(container.textContent).not.toContain("Entrada acessível");
  });

  it("acessibilidade do catálogo (id ou rótulo) exibe o rótulo canônico, sem inventar entrada", () => {
    const { container } = renderDetail({
      facilidades: ["acessibilidade", "Acessibilidade"],
    });
    expect(container.textContent).not.toContain("Entrada acessível");
    // id e rótulo são a mesma facilidade: aparece uma vez.
    // (o atalho de acessibilidade do site não é informação da empresa)
    container.querySelector("[data-accessibility-entry]")?.remove();
    expect(container.textContent?.match(/Acessibilidade/g)).toHaveLength(1);
  });

  it("sem modos de atendimento não inventa 'Presencial'; lista vazia não abre seção em branco", () => {
    const absent = renderDetail({ modos_atendimento: undefined });
    expect(absent.container.textContent).not.toContain("Presencial");
    absent.unmount();
    const empty = renderDetail({ modos_atendimento: ["", "  "] });
    expect(empty.container.textContent).not.toContain("Como atende");
    expect(empty.container.textContent).not.toContain("Presencial");
  });

  it("modos id+rótulo deduplicam no rótulo canônico do SSOT", () => {
    const { container } = renderDetail({
      modos_atendimento: ["consumo_local", "Consumo no Local", "delivery"],
    });
    expect(container.textContent?.match(/Consumo no Local/g)).toHaveLength(1);
    expect(container.textContent).toContain("Delivery");
    expect(container.textContent).not.toContain("Consumo Local");
  });

  it("pagamento: flags + ids/rótulos deduplicam no rótulo canônico, vazio some", () => {
    const { container } = renderDetail({
      aceita_pix: true,
      aceita_cartao: true,
      formas_pagamento: ["pix", "PIX", "credito", "Cartão de Crédito", ""],
    });
    const payments = screen.getByRole("heading", { name: "Pagamento" });
    expect(
      Array.from(payments.parentElement!.querySelectorAll("li")).map(
        (item) => item.textContent,
      ),
    ).toEqual(["PIX", "Cartão", "Cartão de Crédito"]);
    expect(container.textContent?.match(/Cartão de Crédito/g)).toHaveLength(1);
  });

  it("tags: facilidade usa rótulo canônico e duplicadas/vazias somem", () => {
    const { container } = renderDetail({
      especialidades: ["", "Pães artesanais", "pães artesanais"],
      facilidades: ["wifi", "Wi-Fi Grátis", "musica_ao_vivo"],
    });
    expect(container.textContent?.match(/Wi-Fi Grátis/g)).toHaveLength(1);
    expect(container.textContent).toContain("Música ao Vivo");
    expect(container.textContent?.match(/Pães artesanais/gi)).toHaveLength(1);
  });
});
