process.env.TZ = "America/Sao_Paulo";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

function campaign(overrides: Record<string, unknown> = {}) {
  return {
    id: "campaign-1",
    owner_business_id: "empresa-a",
    advertiser_name: "Padaria A",
    advertiser_contact: null,
    title: "Campanha de teste",
    description: "Descricao da campanha",
    image_url: null,
    cta_label: null,
    cta_url: null,
    status: "pending_review",
    review_status: "pending",
    billing_status: "unpaid",
    source: "business",
    placement_key: "sidebar_widget",
    priority: 0,
    // O servico grava a data escolhida como meia-noite UTC
    // (normalizeIsoDate: "2026-12-18" -> "2026-12-18T00:00:00.000Z").
    starts_at: "2026-12-18T00:00:00.000Z",
    ends_at: null,
    budget_total: null,
    territory_ref_id: "loc-empresa-a",
    territory_type: "city",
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

describe("BusinessAdsPage — data da campanha e data de calendario (onda 342A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("inicio gravado como meia-noite UTC aparece no dia escolhido, nao no anterior", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([campaign()]);
    renderPage();

    expect(await screen.findByText(/inicio 18\/12\/2026/)).toBeInTheDocument();
    expect(screen.queryByText(/17\/12\/2026/)).not.toBeInTheDocument();
  });

  it("data invalida nao derruba a pagina nem inventa dia", async () => {
    mocks.listBusinessCampaigns.mockResolvedValue([
      campaign({ starts_at: "nao-e-data" }),
    ]);
    renderPage();

    expect(await screen.findByText(/inicio Data não informada/)).toBeInTheDocument();
  });

  it("data inicial padrao e hoje no fuso local, nao amanha em UTC a noite", async () => {
    // 2026-12-18 22:30 em Sao Paulo = 2026-12-19 01:30 UTC.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-12-19T01:30:00.000Z"));
    mocks.listBusinessCampaigns.mockResolvedValue([]);
    renderPage();

    expect(screen.getByLabelText("Inicio")).toHaveValue("2026-12-18");
  });
});
