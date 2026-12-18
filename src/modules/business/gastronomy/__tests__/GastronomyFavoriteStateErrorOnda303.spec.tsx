import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useFavoritesManager } from "../hooks/useFavorites";
import { GastronomyDetailHeroSection } from "../pages/GastronomyDetailHeroSection";

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";

const serviceMock = vi.hoisted(() => ({
  getCurrentUserFavorites: vi.fn(),
  isBusinessFavorited: vi.fn(),
  getBusinessFavoritesCount: vi.fn(),
  setFavorite: vi.fn(),
  updateFavoritePreferences: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/core/business/services/gastronomy.favorites.queries", () => ({
  FavoritesQueryService: serviceMock,
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" } }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function renderHero(extra: Record<string, unknown> = {}) {
  return render(
    <GastronomyDetailHeroSection
      business={{ name: "Casa Verde", rating: 4.5, total_reviews: 10 }}
      profile={{ delivery_enabled: false }}
      openingStatus={null}
      neighborhoodName="Centro"
      cuisineLabel="Regional"
      isFavorited={false}
      onToggleFavorite={vi.fn()}
      onShare={vi.fn()}
      onBack={vi.fn()}
      isLoading={false}
      {...extra}
    />,
  );
}

describe("Onda 303A — favorito em erro não afirma não-favoritado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    serviceMock.getCurrentUserFavorites.mockResolvedValue([]);
    serviceMock.getBusinessFavoritesCount.mockResolvedValue(0);
    serviceMock.setFavorite.mockResolvedValue(true);
  });

  it("manager expõe erro e não alterna às cegas sobre estado desconhecido", async () => {
    serviceMock.isBusinessFavorited.mockRejectedValue(new Error("rede"));
    const { result } = renderHook(() => useFavoritesManager(BUSINESS_ID), { wrapper });

    await waitFor(() =>
      expect(
        (result.current as { isFavoriteStateError?: boolean }).isFavoriteStateError,
      ).toBe(true),
    );

    await act(async () => {
      await result.current.toggleFavorite();
    });
    expect(serviceMock.setFavorite).not.toHaveBeenCalled();
  });

  it("manager com estado conhecido alterna a partir dele", async () => {
    serviceMock.isBusinessFavorited.mockResolvedValue(true);
    serviceMock.setFavorite.mockResolvedValue(false);
    const { result } = renderHook(() => useFavoritesManager(BUSINESS_ID), { wrapper });

    await waitFor(() => expect(result.current.isFavorited).toBe(true));
    await act(async () => {
      await result.current.toggleFavorite();
    });
    expect(serviceMock.setFavorite).toHaveBeenCalledWith(BUSINESS_ID, false);
  });

  it("hero em erro avisa, desabilita o coração e oferece retry", () => {
    const onRetry = vi.fn();
    renderHero({ isFavoriteStateError: true, onRetryFavoriteState: onRetry });

    expect(
      screen.getByText(/não foi possível verificar seu favorito/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Adicionar aos favoritos" }),
    ).not.toBeInTheDocument();
    const heart = screen.getByRole("button", { name: /verificar favorito/i });
    expect(heart).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("hero carregando desabilita o coração sem afirmar estado", () => {
    renderHero({ isFavoriteStateLoading: true });
    expect(
      screen.queryByRole("button", { name: "Adicionar aos favoritos" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /verificando favorito/i })).toBeDisabled();
  });

  it("hero com estado conhecido mantém o coração operável", () => {
    renderHero();
    expect(
      screen.getByRole("button", { name: "Adicionar aos favoritos" }),
    ).toBeEnabled();
  });
});
