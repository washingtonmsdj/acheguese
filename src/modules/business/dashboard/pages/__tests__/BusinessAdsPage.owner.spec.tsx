import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BusinessAdsPage from "../BusinessAdsPage";

const mocks = vi.hoisted(() => ({
  context: null as unknown,
  list: vi.fn(),
  request: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => mocks.context,
}));

vi.mock(
  "@/core/business/promotions/services/AdCampaignRequestService",
  () => ({
    AdCampaignRequestService: {
      listBusinessCampaigns: mocks.list,
      requestBusinessCampaign: mocks.request,
    },
  }),
);

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function contextFor(id: string, name: string) {
  return {
    businessId: `profile-${id}`,
    publicUrl: `/empresa/${id}`,
    business: {
      id,
      business_data_id: id,
      profile_id: `profile-${id}`,
      name,
      description: `Descricao de ${name}`,
      banner_url: null,
      logo_url: null,
      location_id: `loc-${id}`,
      geographic_path: "brasil/bahia/salvador",
      email: null,
      whatsapp: null,
      phone: null,
      location: { full_name: "Salvador", type: "city" },
    },
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const element = () => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusinessAdsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(element());
  return { ...view, rerenderPage: () => view.rerender(element()) };
}

describe("BusinessAdsPage — campanhas amarradas à empresa dona", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue([]);
    mocks.request.mockResolvedValue("campaign-1");
    mocks.context = contextFor("empresa-a", "Padaria A");
  });

  it("trocar de empresa descarta o rascunho da anterior e envia só dados da nova dona", async () => {
    const view = renderPage();
    const title = await screen.findByLabelText("Titulo");
    fireEvent.change(title, { target: { value: "Promocao secreta da A" } });
    fireEvent.change(screen.getByLabelText("Descricao"), {
      target: { value: "Texto digitado para a empresa A" },
    });

    mocks.context = contextFor("empresa-b", "Mercado B");
    view.rerenderPage();

    expect(await screen.findByLabelText("Titulo")).toHaveValue(
      "Conheca Mercado B",
    );
    expect(screen.getByLabelText("Descricao")).toHaveValue(
      "Descricao de Mercado B",
    );
    expect(screen.getByLabelText("URL do CTA")).toHaveValue("/empresa/empresa-b");

    fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/ }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
    expect(mocks.request).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerBusinessId: "empresa-b",
        advertiserName: "Mercado B",
        title: "Conheca Mercado B",
        description: "Descricao de Mercado B",
        ctaUrl: "/empresa/empresa-b",
        territoryRefId: "loc-empresa-b",
      }),
    );
  });

  it("erro ao listar campanhas não vira lista vazia e oferece nova tentativa", async () => {
    mocks.list.mockRejectedValueOnce(new Error("falha de leitura"));
    renderPage();

    expect(
      await screen.findByText(/Não foi possível carregar campanhas|falha de leitura/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Nenhuma campanha solicitada."),
    ).not.toBeInTheDocument();

    mocks.list.mockResolvedValueOnce([]);
    fireEvent.click(
      screen.getByRole("button", { name: /Tentar novamente/ }),
    );
    expect(
      await screen.findByText("Nenhuma campanha solicitada."),
    ).toBeInTheDocument();
  });

  it("lista vazia provada continua sendo exibida como vazia", async () => {
    renderPage();
    expect(
      await screen.findByText("Nenhuma campanha solicitada."),
    ).toBeInTheDocument();
  });
});
