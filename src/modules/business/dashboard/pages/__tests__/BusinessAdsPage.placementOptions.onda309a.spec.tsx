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

describe("BusinessAdsPage — posições oferecidas têm entrega (onda 309A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listBusinessCampaigns.mockResolvedValue([]);
  });

  it("select só oferece posições com superfície de entrega", async () => {
    renderPage();
    const select = await screen.findByLabelText("Posicao");
    const values = Array.from(select.querySelectorAll("option")).map(
      (option) => option.value,
    );
    expect(values).toEqual(["sidebar_widget", "feed_sponsored"]);
  });

  it("campanha antiga em banner continua rotulada no histórico", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([
      {
        id: "campaign-1",
        owner_business_id: "empresa-a",
        advertiser_name: "Padaria A",
        advertiser_contact: null,
        title: "Campanha antiga",
        description: "Descricao da campanha",
        image_url: null,
        cta_label: null,
        cta_url: null,
        status: "paused",
        review_status: "approved",
        billing_status: "paid",
        source: "self_service",
        placement_key: "banner_top",
        priority: 0,
        starts_at: "2026-12-01T00:00:00.000Z",
        ends_at: null,
        budget_total: null,
        territory_ref_id: "loc-empresa-a",
        territory_type: "city",
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-01T00:00:00.000Z",
      },
    ]);
    renderPage();
    expect(await screen.findByText(/Banner superior/)).toBeInTheDocument();
  });
});
