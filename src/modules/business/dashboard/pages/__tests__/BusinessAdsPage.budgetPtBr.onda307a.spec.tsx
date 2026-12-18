import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listBusinessCampaigns: vi.fn(),
  requestBusinessCampaign: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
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

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusinessAdsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function submitBudget(value: string) {
  renderPage();
  fireEvent.change(screen.getByLabelText("Orcamento planejado"), {
    target: { value },
  });
  fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/ }));
}

describe("BusinessAdsPage orçamento pt-BR (onda 307A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listBusinessCampaigns.mockResolvedValue([]);
    mocks.requestBusinessCampaign.mockResolvedValue("campaign-1");
  });

  it.each([
    ["1.500", 1500],
    ["1.500,00", 1500],
    ["R$ 2.750,50", 2750.5],
    ["300", 300],
    ["0,00", 0],
  ])("orçamento %s grava %s (ponto é milhar, vírgula é decimal)", async (input, expected) => {
    await submitBudget(input);
    await waitFor(() => expect(mocks.requestBusinessCampaign).toHaveBeenCalledTimes(1));
    expect(mocks.requestBusinessCampaign.mock.calls[0][0].budgetTotal).toBe(expected);
  });

  it("orçamento vazio continua ausência (null), não zero inventado", async () => {
    await submitBudget("");
    await waitFor(() => expect(mocks.requestBusinessCampaign).toHaveBeenCalledTimes(1));
    expect(mocks.requestBusinessCampaign.mock.calls[0][0].budgetTotal).toBeNull();
  });

  it.each(["25.50", "1e3", "0x10", "-50", "10,999", "1.50", "abc"])(
    "orçamento fora do contrato pt-BR %s é recusado sem solicitar campanha",
    async (input) => {
      await submitBudget(input);
      await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
      expect(mocks.requestBusinessCampaign).not.toHaveBeenCalled();
    },
  );
});
