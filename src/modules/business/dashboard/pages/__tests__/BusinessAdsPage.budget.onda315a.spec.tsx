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
    review_status: "pending",
    billing_status: "unpaid",
    source: "self_service",
    placement_key: "sidebar_widget",
    priority: 0,
    starts_at: "2026-12-01T12:00:00.000Z",
    ends_at: null,
    budget_total: null,
    territory_ref_id: "loc-empresa-a",
    territory_type: "city",
    created_at: "2026-12-01T12:00:00.000Z",
    updated_at: "2026-12-01T12:00:00.000Z",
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

describe("BusinessAdsPage — orcamento planejado na lista (onda 315A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mostra o orcamento solicitado formatado em BRL", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([campaign({ budget_total: 1500 })]);
    renderPage();

    expect(await screen.findByText(/Orcamento planejado: R\$\s*1\.500,00/)).toBeInTheDocument();
  });

  it("orcamento ausente e ausencia explicita, nunca R$ 0 inventado", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([campaign({ budget_total: null })]);
    renderPage();

    expect(await screen.findByText(/Sem orcamento planejado informado/)).toBeInTheDocument();
    expect(screen.queryByText(/Orcamento planejado: R\$/)).not.toBeInTheDocument();
  });

  it("zero gravado continua zero visivel", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([campaign({ budget_total: 0 })]);
    renderPage();

    expect(await screen.findByText(/Orcamento planejado: R\$\s*0,00/)).toBeInTheDocument();
  });
});
