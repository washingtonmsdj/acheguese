import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ContaFavoritosPage from "./ContaFavoritosPage";

const getCurrentUserFavorites = vi.fn();
const setFavorite = vi.fn();

vi.mock("@/core/business/services/gastronomy.favorites.queries", () => ({
  FavoritesQueryService: {
    getCurrentUserFavorites: (...args: unknown[]) => getCurrentUserFavorites(...args),
    setFavorite: (...args: unknown[]) => setFavorite(...args),
  },
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/modules/profile/components/AccountSettingsShell", () => ({
  AccountSettingsShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider><QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/conta/favoritos"]}>
        <ContaFavoritosPage />
      </MemoryRouter>
    </QueryClientProvider></HelmetProvider>,
  );
}

const favorite = {
  favorite_id: "fav-1",
  business_id: "biz-1",
  business_name: "Padaria Sol",
  business_slug: "padaria-sol",
  business_description: "Pães artesanais",
  business_logo_url: null,
  business_banner_url: null,
  business_rating: 4.8,
  business_total_reviews: 12,
  business_is_verified: true,
  business_geographic_path: "ba/salvador/pituba",
  cuisine_type: null,
  delivery_enabled: null,
  price_range: null,
  notify_on_promotions: false,
  notify_on_new_items: false,
  notes: null,
  tags: [],
  favorited_at: "2026-12-17T00:00:00.000Z",
};

describe("ContaFavoritosPage", () => {
  beforeEach(() => {
    getCurrentUserFavorites.mockReset();
    setFavorite.mockReset();
  });

  it("erro de leitura não vira lista vazia e oferece nova tentativa", async () => {
    getCurrentUserFavorites.mockRejectedValueOnce(new Error("boom"));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar seus favoritos",
    );
    expect(screen.queryByText("Nenhum favorito ainda")).not.toBeInTheDocument();

    getCurrentUserFavorites.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(await screen.findByText("Nenhum favorito ainda")).toBeInTheDocument();
  });

  it("lista favoritos reais com link da empresa e remoção pelo serviço canônico", async () => {
    getCurrentUserFavorites.mockResolvedValue([favorite]);
    setFavorite.mockResolvedValue(false);
    renderPage();

    const link = await screen.findByRole("link", { name: "Padaria Sol" });
    expect(link.getAttribute("href")).toContain("padaria-sol");
    expect(screen.getByText("1 empresa salva")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Remover Padaria Sol dos favoritos" }),
    );
    await waitFor(() => expect(setFavorite).toHaveBeenCalledWith("biz-1", false));
  });
});
