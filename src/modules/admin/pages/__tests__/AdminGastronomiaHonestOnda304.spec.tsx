import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({
  getStats: vi.fn(),
  getMenuStats: vi.fn(),
  getAllProfiles: vi.fn(),
  getAllMenus: vi.fn(),
  getAllMenuItems: vi.fn(),
  getIntegritySummary: vi.fn(),
  getPromotionOwnershipSummary: vi.fn(),
  getBusinessesByNiche: vi.fn(),
  toggleActive: vi.fn(),
  deleteProfile: vi.fn(),
  toggleMenuItem: vi.fn(),
  toggleMenu: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("@/core/admin", () => ({ adminGastronomyService: svc }));
vi.mock("sonner", () => ({ toast }));

import AdminGastronomia from "../AdminGastronomia";

const emptyPage = { data: [], count: 0, page: 1, limit: 20, totalPages: 0 };

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminGastronomia />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  svc.getStats.mockResolvedValue({
    total: 0, active: 0, inactive: 0, byCategory: {}, byPriceRange: {}, withDelivery: 0, withMenu: 0,
  });
  svc.getMenuStats.mockResolvedValue({
    totalMenus: 0, totalItems: 0, totalCategories: 0, avgItemsPerMenu: null, avgPricePerItem: null,
  });
  svc.getAllProfiles.mockResolvedValue(emptyPage);
  svc.getAllMenus.mockResolvedValue(emptyPage);
  svc.getAllMenuItems.mockResolvedValue(emptyPage);
  svc.getBusinessesByNiche.mockResolvedValue({ data: [], count: 0, totalPages: 0 });
  svc.getIntegritySummary.mockResolvedValue({
    profilesWithoutMenus: 0, menusWithoutCategories: 0, categoriesWithoutItems: 0,
    itemsWithoutPrice: 0, itemsWithoutImage: 0, inactiveProfilesWithActiveMenus: 0,
  });
  svc.getPromotionOwnershipSummary.mockResolvedValue({
    gastronomyBusinesses: 0, promotionsTotal: 0, promotionsActive: 0,
    couponsTotal: null, couponsActive: null, menuPromotionsTotal: 0, menuPromotionsActive: 0,
  });
});

describe("AdminGastronomia honesto (onda 304)", () => {
  it("erro nas metricas mostra indisponivel e —, nunca zero inventado", async () => {
    svc.getStats.mockRejectedValue(new Error("boom"));
    svc.getMenuStats.mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText(/Metricas de gastronomia indisponiveis/)).toBeTruthy();
    expect(screen.getByText(/Sem denominador medido/)).toBeTruthy();
    expect(screen.queryByText("0 ativos")).toBeNull();
    expect(screen.getByText(/— ativos/)).toBeTruthy();
  });

  it("zero confirmado e vazio confirmado aparecem como zero/vazio", async () => {
    renderPage();
    expect(await screen.findByText("Nenhum perfil encontrado.")).toBeTruthy();
    expect(screen.getByText("0 ativos")).toBeTruthy();
    expect(screen.getByText(/Media: — por menu/)).toBeTruthy();
  });

  it("erro na fila de perfis nao vira lista vazia", async () => {
    svc.getAllProfiles.mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText(/Falha ao carregar perfis/)).toBeTruthy();
    expect(screen.queryByText("Nenhum perfil encontrado.")).toBeNull();
  });

  it("mutacao que devolve false nao mostra sucesso", async () => {
    svc.getAllProfiles.mockResolvedValue({
      data: [{
        id: "p1", cuisine_type: "pizza", price_range: "$$", delivery_enabled: true,
        status: "active", business: { id: "b1", name: "Pizzaria", slug: "p", logo_url: null, category: null },
      }],
      count: 1, page: 1, limit: 20, totalPages: 1,
    });
    svc.toggleActive.mockResolvedValue(false);
    const { container } = renderPage();
    expect(await screen.findByText("Pizzaria")).toBeTruthy();
    const buttons = container.querySelectorAll("tbody button");
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("integridade: cupons sem vinculo mostram —/—, nao 0/0", async () => {
    renderPage();
    const tab = await screen.findByRole("tab", { name: /Integridade/ });
    fireEvent.mouseDown(tab);
    fireEvent.click(tab);
    expect(await screen.findByText(/Coupons ativos\/total/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("—/—")).toBeTruthy());
  });
});
