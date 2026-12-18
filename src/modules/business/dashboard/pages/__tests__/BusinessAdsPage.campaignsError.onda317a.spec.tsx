import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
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

describe("BusinessAdsPage — erro de leitura nao e lista vazia (onda 317A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falha ao listar mostra erro com retry, nunca 'Nenhuma campanha solicitada'", async () => {
    mocks.listBusinessCampaigns.mockRejectedValueOnce(
      new Error("Não foi possível carregar campanhas."),
    );
    renderPage();

    expect(
      await screen.findByText("Não foi possível carregar campanhas."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma campanha solicitada.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tentar novamente/i })).toBeEnabled();
  });

  it("retry que sucede com lista vazia troca o erro pelo vazio provado", async () => {
    mocks.listBusinessCampaigns
      .mockRejectedValueOnce(new Error("Não foi possível carregar campanhas."))
      .mockResolvedValueOnce([]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /tentar novamente/i }));

    expect(await screen.findByText("Nenhuma campanha solicitada.")).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível carregar campanhas.")).not.toBeInTheDocument();
    expect(mocks.listBusinessCampaigns).toHaveBeenCalledTimes(2);
  });

  it("lista vazia provada nao mostra erro nem retry", async () => {
    mocks.listBusinessCampaigns.mockResolvedValueOnce([]);
    renderPage();

    expect(await screen.findByText("Nenhuma campanha solicitada.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /tentar novamente/i })).not.toBeInTheDocument();
  });
});
