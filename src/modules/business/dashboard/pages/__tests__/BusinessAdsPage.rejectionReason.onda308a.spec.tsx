import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listBusinessCampaigns: vi.fn(),
  requestBusinessCampaign: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({
    businessId: "empresa-a",
    businessDataId: "empresa-a",
    planTier: "free",
    entitlements: {},
    isGastronomyEligible: false,
    isGastronomyActive: false,
    premiumUrl: null,
    publicUrl: "https://achegue.se/empresa-a",
    business: {
      id: "empresa-a",
      business_data_id: "empresa-a",
      name: "Padaria A",
      description: "Descricao da Padaria A",
      banner_url: null,
      logo_url: null,
      geographic_path: "/br/ba/salvador",
      location_id: "loc-empresa-a",
      location: { full_name: "Salvador", type: "city" },
      email: null,
      whatsapp: null,
      phone: null,
    },
  }),
}));

vi.mock("@/core/business/promotions/services/AdCampaignRequestService", () => ({
  AdCampaignRequestService: {
    listBusinessCampaigns: mocks.listBusinessCampaigns,
    requestBusinessCampaign: mocks.requestBusinessCampaign,
  },
}));

import BusinessAdsPage from "../BusinessAdsPage";

function campaign(overrides: Record<string, unknown>) {
  return {
    id: "campaign-1",
    owner_business_id: "empresa-a",
    advertiser_name: "Padaria A",
    advertiser_contact: null,
    title: "Campanha teste",
    description: "Descricao da campanha",
    image_url: null,
    cta_label: null,
    cta_url: null,
    status: "paused",
    review_status: "rejected",
    billing_status: "unpaid",
    source: "self_service",
    placement_key: "sidebar_widget",
    priority: 0,
    starts_at: "2026-12-01T00:00:00.000Z",
    ends_at: null,
    budget_total: null,
    territory_ref_id: "loc-empresa-a",
    territory_type: "city",
    rejection_reason: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusinessAdsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("BusinessAdsPage — motivo da rejeição da campanha (onda 308A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("campanha rejeitada mostra o motivo registrado na revisão", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([
      campaign({ rejection_reason: "Imagem sem relacao com a empresa." }),
    ]);
    renderPage();

    expect(await screen.findByText("Rejeitado")).toBeInTheDocument();
    expect(
      screen.getByText(/Motivo da rejeição: Imagem sem relacao com a empresa\./),
    ).toBeInTheDocument();
  });

  it("campanha rejeitada sem motivo não inventa motivo: ausência é explícita", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([
      campaign({ rejection_reason: "   " }),
    ]);
    renderPage();

    expect(await screen.findByText("Rejeitado")).toBeInTheDocument();
    expect(
      screen.getByText(/Motivo da rejeição não informado pela revisão\./),
    ).toBeInTheDocument();
  });

  it("motivo antigo não aparece em campanha aprovada depois", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([
      campaign({
        review_status: "approved",
        billing_status: "paid",
        status: "active",
        rejection_reason: "Imagem sem relacao com a empresa.",
      }),
    ]);
    renderPage();

    expect(await screen.findByText("Aprovado")).toBeInTheDocument();
    expect(screen.queryByText(/Motivo da rejeição/)).toBeNull();
  });
});
