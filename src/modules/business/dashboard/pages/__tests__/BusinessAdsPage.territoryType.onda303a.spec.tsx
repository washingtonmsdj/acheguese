import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mapBusinessDataToBusiness } from "@/core/business/services/business.mappers";
import type { BusinessDataWithProfiles } from "@/core/business/types";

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

function contextFor(locationType: string | undefined) {
  return {
    businessId: "empresa-1",
    businessDataId: "empresa-1",
    planTier: "free",
    entitlements: {},
    isGastronomyEligible: false,
    isGastronomyActive: false,
    premiumUrl: null,
    publicUrl: "/ba/salvador/pituba/empresas/padaria",
    business: {
      id: "empresa-1",
      business_data_id: "empresa-1",
      name: "Padaria",
      description: "Descricao da padaria",
      banner_url: null,
      logo_url: null,
      // Bairro ocupa o 4º segmento (/br/:uf/:cidade/:bairro): o path
      // sozinho não distingue district de neighborhood.
      geographic_path: "/br/ba/salvador/pituba",
      location_id: "loc-pituba",
      location: {
        name: "Pituba",
        full_name: "Pituba, Salvador - BA",
        type: locationType,
        geographic_path: "/br/ba/salvador/pituba",
      },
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

describe("BusinessAdsPage — tipo do território da campanha (onda 303A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listBusinessCampaigns.mockResolvedValue([]);
    mocks.requestBusinessCampaign.mockResolvedValue("campaign-1");
  });

  it("usa locations.type (neighborhood), não infere district do path", async () => {
    mocks.context = contextFor("neighborhood");
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/ }));

    await waitFor(() => expect(mocks.requestBusinessCampaign).toHaveBeenCalledTimes(1));
    expect(mocks.requestBusinessCampaign.mock.calls[0][0]).toMatchObject({
      territoryRefId: "loc-pituba",
      territoryType: "neighborhood",
      targets: [{ locationId: "loc-pituba", targetScope: "neighborhood" }],
    });
  });

  it("tipo fora do contrato de campanha bloqueia sem inventar city", () => {
    mocks.context = contextFor("state");
    renderPage();

    expect(screen.getByRole("button", { name: /Solicitar anuncio/ })).toBeDisabled();
    expect(
      screen.getByText(/territorio principal da empresa nao e um territorio de anuncio valido/),
    ).toBeInTheDocument();
    expect(mocks.requestBusinessCampaign).not.toHaveBeenCalled();
  });

  it("mapper preserva locations.type no modelo da empresa", () => {
    const business = mapBusinessDataToBusiness({
      id: "empresa-1",
      profile_id: "empresa-1",
      business_name: "Padaria",
      location_id: "loc-pituba",
      location: {
        name: "Pituba",
        full_name: "Pituba, Salvador - BA",
        type: "neighborhood",
        geographic_path: "/br/ba/salvador/pituba",
      },
    } as BusinessDataWithProfiles);

    expect(business.location?.type).toBe("neighborhood");
  });
});
