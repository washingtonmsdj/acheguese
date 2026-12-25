import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MyFavoritesPage from "../pages/MyFavoritesPage";

const favoritesState = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" } }),
}));

vi.mock("../hooks/useFavorites", () => ({
  useUserFavorites: () => favoritesState.current,
  useSetFavorite: () => ({ isPending: false, mutate: () => {} }),
}));

vi.mock("../components/FavoriteBusinessCard", () => ({
  FavoriteBusinessCard: ({ favorite }: { favorite: { business_name: string } }) => (
    <article>{favorite.business_name}</article>
  ),
}));

vi.mock("react-helmet-async", () => ({
  Helmet: () => null,
}));

vi.mock("@/core/verticals/gastronomy/routes/gastronomyPublicRoutes", () => ({
  gastronomyPublicRoutes: {
    favorites: () => "/gastronomia/favoritos",
    home: () => "/gastronomia",
  },
}));

const favorite = {
  favorite_id: "fav-1",
  business_id: "biz-1",
  business_name: "Açaí da Praça",
  business_slug: "acai-da-praca",
  business_description: "Pizza de calabresa e sucos",
  business_logo_url: null,
  business_banner_url: null,
  business_rating: 4.8,
  business_total_reviews: 10,
  business_is_verified: true,
  business_geographic_path: null,
  cuisine_type: "Brasileira",
  delivery_enabled: true,
  price_range: null,
  notify_on_promotions: false,
  notify_on_new_items: false,
  notes: null,
  tags: [],
  favorited_at: "2026-12-01T00:00:00Z",
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <MyFavoritesPage />
    </MemoryRouter>,
  );

/**
 * Onda 304A — busca nos favoritos não é cega a acento.
 *
 * Residual sinalizado nas ondas 294A/300A–303A: a busca de
 * `MyFavoritesPage` comparava só `toLowerCase().includes()` (substring
 * contígua): "acai" não achava "Açaí da Praça" e "calabresa pizza"
 * não achava "Pizza de calabresa" — "Nenhum resultado" com o favorito
 * existindo. Erro≠vazio nesta página já foi fechado em 278/281.
 */
describe("Onda 304A — busca nos favoritos sem acento", () => {
  beforeEach(() => {
    favoritesState.current = {
      data: [favorite],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
  });

  it("busca sem acento acha nome acentuado", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Buscar nos favoritos"), {
      target: { value: "acai praca" },
    });
    expect(screen.getByText("Açaí da Praça")).toBeTruthy();
    expect(screen.queryByText("Nenhum resultado")).toBeNull();
  });

  it("busca multi-palavra em qualquer ordem acha a descrição", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Buscar nos favoritos"), {
      target: { value: "calabresa pizza" },
    });
    expect(screen.getByText("Açaí da Praça")).toBeTruthy();
  });

  it("vazio real continua vazio e termo sem match continua sem resultado", () => {
    favoritesState.current = {
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    const { unmount } = renderPage();
    expect(screen.getByText("Nenhum favorito ainda")).toBeTruthy();
    unmount();

    favoritesState.current = {
      data: [favorite],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    renderPage();
    fireEvent.change(screen.getByLabelText("Buscar nos favoritos"), {
      target: { value: "sushi" },
    });
    expect(screen.getByText("Nenhum resultado")).toBeTruthy();
  });
});
