import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  formatCampaignDate,
  todayInputValue,
  validateAdWindow,
} from "../businessAdsForm";

const listBusinessCampaigns = vi.fn();
const requestBusinessCampaign = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();

vi.mock("@/core/business/promotions/services/AdCampaignRequestService", () => ({
  AdCampaignRequestService: {
    listBusinessCampaigns: (...args: unknown[]) => listBusinessCampaigns(...args),
    requestBusinessCampaign: (...args: unknown[]) =>
      requestBusinessCampaign(...args),
  },
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({
    businessId: "profile-1",
    publicUrl: "/empresa/loja",
    business: {
      id: "biz-1",
      business_data_id: "biz-1",
      name: "Loja Teste",
      description: "Descricao da loja teste",
      banner_url: null,
      logo_url: null,
      email: null,
      whatsapp: null,
      phone: null,
      location_id: "loc-1",
      geographic_path: "brasil/bahia/salvador",
      location: { full_name: "Salvador", type: "city" },
    },
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    success: (...args: unknown[]) => toastSuccess(...args),
  },
}));

import BusinessAdsPage from "../BusinessAdsPage";

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BusinessAdsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("businessAdsForm (onda 283A)", () => {
  it("hoje é o dia local, não o dia UTC", () => {
    // 2026-12-18 23:30 local ainda é 18, mesmo já sendo 19 em UTC-3->UTC.
    expect(todayInputValue(new Date(2026, 11, 18, 23, 30))).toBe("2026-12-18");
    expect(todayInputValue(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
  });

  it("janela invertida é recusada; fim vazio e fim igual ao início valem", () => {
    expect(validateAdWindow("2026-12-20", "2026-12-19")).toMatch(/anterior/);
    expect(validateAdWindow("2026-12-20", "")).toBeNull();
    expect(validateAdWindow("2026-12-20", "2026-12-20")).toBeNull();
    expect(validateAdWindow("", "2026-12-20")).toMatch(/início/);
  });

  it("data inválida/ausente não derruba nem inventa; meia-noite UTC não volta um dia", () => {
    expect(formatCampaignDate("lixo")).toBe("Data inválida registrada");
    expect(formatCampaignDate(null)).toBe("Sem data registrada");
    expect(formatCampaignDate("2026-12-20T00:00:00.000Z")).toBe("20/12/2026");
  });
});

describe("BusinessAdsPage (onda 283A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listBusinessCampaigns.mockResolvedValue([]);
    requestBusinessCampaign.mockResolvedValue("campaign-1");
  });

  it("erro ao listar ≠ nenhuma campanha: alerta com retry, sem vazio falso", async () => {
    listBusinessCampaigns.mockRejectedValueOnce(new Error("rede caiu"));
    renderPage();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Nenhuma campanha solicitada.")).toBeNull();
    listBusinessCampaigns.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Nenhuma campanha solicitada.")).toBeTruthy();
  });

  it("campanha com data inválida renderiza declarando o problema", async () => {
    listBusinessCampaigns.mockResolvedValue([
      {
        id: "c1",
        title: "Promo",
        description: "Descricao",
        placement_key: "sidebar_widget",
        starts_at: "nao-e-data",
        review_status: "pending",
        billing_status: "unpaid",
      },
    ]);
    renderPage();
    expect(await screen.findByText(/Data não informada/)).toBeTruthy();
  });

  it("fim antes do início bloqueia antes do RPC", async () => {
    renderPage();
    await screen.findByText("Nenhuma campanha solicitada.");
    fireEvent.change(screen.getByLabelText("Inicio"), {
      target: { value: "2026-12-20" },
    });
    fireEvent.change(screen.getByLabelText("Fim"), {
      target: { value: "2026-12-19" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/ }));
    expect(toastError).toHaveBeenCalled();
    expect(requestBusinessCampaign).not.toHaveBeenCalled();
  });

  it("orçamento PT-BR 1.234,56 chega como 1234.56; negativo bloqueia", async () => {
    renderPage();
    await screen.findByText("Nenhuma campanha solicitada.");
    const budget = screen.getByLabelText("Orcamento planejado");
    fireEvent.change(budget, { target: { value: "-10,00" } });
    fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/ }));
        expect(toastError).toHaveBeenCalled();
    expect(requestBusinessCampaign).not.toHaveBeenCalled();

    fireEvent.change(budget, { target: { value: "1.234,56" } });
    fireEvent.click(screen.getByRole("button", { name: /Solicitar anuncio/ }));
    await waitFor(() => expect(requestBusinessCampaign).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(requestBusinessCampaign.mock.calls[0][0]).toMatchObject({
      budgetTotal: 1234.56,
    });
  });
});
