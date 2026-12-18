import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: null as unknown,
  listBusinessCampaigns: vi.fn(),
  requestBusinessCampaign: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => mocks.context,
}));

vi.mock("@/core/business/promotions/services/AdCampaignRequestService", () => ({
  AdCampaignRequestService: {
    listBusinessCampaigns: mocks.listBusinessCampaigns,
    requestBusinessCampaign: mocks.requestBusinessCampaign,
  },
}));

import BusinessAdsPage from "../BusinessAdsPage";

function contextFor(name: string, id: string) {
  return {
    businessId: id,
    businessDataId: id,
    planTier: "free",
    entitlements: {},
    isGastronomyEligible: false,
    isGastronomyActive: false,
    premiumUrl: null,
    publicUrl: `https://achegue.se/${id}`,
    business: {
      id,
      business_data_id: id,
      name,
      description: `Descricao da ${name}`,
      banner_url: `https://img.example/${id}.jpg`,
      logo_url: null,
      geographic_path: "/br/ba/salvador",
      location_id: `loc-${id}`,
      location: { full_name: "Salvador", type: "city" },
      email: null,
      whatsapp: null,
      phone: null,
    },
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

describe("BusinessAdsPage — troca de empresa (onda 302A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listBusinessCampaigns.mockResolvedValue([]);
  });

  it("não mantém título/CTA/imagem da empresa anterior ao trocar de empresa", () => {
    mocks.context = contextFor("Padaria A", "empresa-a");
    const { rerender } = renderPage();

    expect(screen.getByLabelText("Titulo")).toHaveValue("Conheca Padaria A");
    expect(screen.getByLabelText("URL do CTA")).toHaveValue("https://achegue.se/empresa-a");

    // Troca de empresa sem remontar a rota (Outlet sem key na shell):
    // o formulário precisa nascer da empresa atual, nunca da anterior.
    mocks.context = contextFor("Mercado B", "empresa-b");
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <BusinessAdsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText("Titulo")).toHaveValue("Conheca Mercado B");
    expect(screen.getByLabelText("Descricao")).toHaveValue("Descricao da Mercado B");
    expect(screen.getByLabelText("URL do CTA")).toHaveValue("https://achegue.se/empresa-b");
    expect(screen.getByLabelText("Imagem")).toHaveValue("https://img.example/empresa-b.jpg");
  });
});
