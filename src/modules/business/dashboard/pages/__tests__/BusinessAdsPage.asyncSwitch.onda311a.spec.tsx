import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
      description: `Descricao da ${name} com tamanho suficiente`,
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

describe("BusinessAdsPage — sucesso assíncrono após troca de empresa (onda 311A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listBusinessCampaigns.mockResolvedValue([]);
  });

  it("sucesso da empresa A não apaga edição nem invalida a lista da empresa B", async () => {
    let resolveRequest!: (id: string) => void;
    mocks.requestBusinessCampaign.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveRequest = resolve;
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const tree = () => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <BusinessAdsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    mocks.context = contextFor("Padaria A", "empresa-a");
    const { rerender } = render(tree());
    fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/i }));
    await waitFor(() => expect(mocks.requestBusinessCampaign).toHaveBeenCalledTimes(1));
    expect(mocks.requestBusinessCampaign.mock.calls[0][0].ownerBusinessId).toBe("empresa-a");

    // Troca de empresa com a solicitação em voo (Outlet sem key) e edita o
    // formulário da empresa B antes de a resposta da A chegar.
    mocks.context = contextFor("Mercado B", "empresa-b");
    rerender(tree());
    fireEvent.change(screen.getByLabelText("Titulo"), {
      target: { value: "Campanha editada da B" },
    });

    await act(async () => {
      resolveRequest("campanha-a");
    });

    // A edição da B sobrevive ao sucesso da A…
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["business-ad-campaigns", "empresa-a"],
      }),
    );
    expect(screen.getByLabelText("Titulo")).toHaveValue("Campanha editada da B");
    // …e quem é invalidada é a lista da dona da solicitação, não a da B.
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: ["business-ad-campaigns", "empresa-b"],
    });
  });

  it("sucesso na mesma empresa reseta o formulário e invalida a própria lista", async () => {
    mocks.requestBusinessCampaign.mockResolvedValue("campanha-a");
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    mocks.context = contextFor("Padaria A", "empresa-a");
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <BusinessAdsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Titulo"), {
      target: { value: "Titulo temporario da A" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/i }));

    await waitFor(() =>
      expect(screen.getByLabelText("Titulo")).toHaveValue("Conheca Padaria A"),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["business-ad-campaigns", "empresa-a"],
    });
  });
});
