import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 287B — overview da comunidade, previas restantes (modulos,
// discussoes, eventos, stats): erro de leitura mostra alerta + retry
// e mantem lista stale; nunca o estado vazio nem contagem zero.
// Grupos ja foram cobertos na 285B e nao sao repetidos aqui.

type QueryState = {
  data: unknown;
  isLoading: boolean;
  isError: boolean;
  isRefetching: boolean;
  refetch: ReturnType<typeof vi.fn>;
};

const queries = vi.hoisted(() => ({
  byKey: new Map<string, QueryState>(),
}));

function queryState(key: string): QueryState {
  let state = queries.byKey.get(key);
  if (!state) {
    state = {
      data: undefined,
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: vi.fn(),
    };
    queries.byKey.set(key, state);
  }
  return state;
}

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey: unknown[] }) =>
    queryState(String(options.queryKey[1])),
}));

vi.mock("@/app/config/launchScope", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/app/config/launchScope")>();
  return {
    ...actual,
    isLaunchSurfaceEnabled: () => true,
    isLaunchCommunityPostEnabled: () => true,
  };
});

const feed = vi.hoisted(() => ({
  current: {
    posts: [] as unknown[],
    isLoading: false,
    isError: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    isRefetching: false,
    loadMore: vi.fn(),
    refetch: vi.fn(),
  },
}));

vi.mock("@/core/community-feed/hooks/useCommunityFeed", () => ({
  useCommunityFeedSimple: () => feed.current,
}));

vi.mock("@/core/business/promotions", () => ({
  useAdDelivery: () => ({ campaign: null, isLoading: false }),
  SponsoredAdCard: () => null,
}));

vi.mock("@/core/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ canonical: () => "/empresas/pituba/exemplo" }),
}));

vi.mock("@/core/routing/hooks/useFriendlyModuleUrls", () => ({
  useFriendlyModuleUrls: () => ({
    business: "/empresas",
    classifieds: "/classificados",
    gastronomy: "/gastronomia",
    services: "/servicos",
    events: "/eventos",
    map: "/mapa",
  }),
}));

vi.mock("@/core/routing/hooks/useCommunityUrls", () => ({
  useCommunityUrls: () => ({
    feed: "/comunidade/ba/salvador/pituba",
    groups: "/comunidade/ba/salvador/pituba/grupos",
    groupDetail: (id: string) => `/comunidade/ba/salvador/pituba/grupos/${id}`,
  }),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: null }),
}));

import { CommunityOverviewSurface } from "./CommunityOverviewSurface";

function renderSurface(
  activeView?: "business" | "services" | "classifieds" | "gastronomy" | "discussions",
) {
  return render(
    <MemoryRouter>
      <CommunityOverviewSurface
        territoryName="Pituba"
        territoryFilter={{ scope: "location", location_id: "location-pituba" }}
        onRequireLogin={vi.fn()}
        loginHref="/login"
        activeView={activeView}
      />
    </MemoryRouter>,
  );
}

describe("CommunityOverviewSurface previas — erro != vazio", () => {
  beforeEach(() => {
    queries.byKey.clear();
    feed.current = {
      posts: [],
      isLoading: false,
      isError: false,
      error: null,
      hasNextPage: false,
      isFetchingNextPage: false,
      isRefetching: false,
      loadMore: vi.fn(),
      refetch: vi.fn(),
    };
  });

  it("empresas: falha mostra alerta + retry, nao 'nenhuma empresa'", () => {
    queryState("featured-businesses").isError = true;
    renderSurface("business");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar as empresas. Isso não significa que a lista esteja vazia.",
    );
    expect(
      screen.queryByText("Nenhuma empresa ativa cadastrada nesta comunidade."),
    ).toBeNull();

    fireEvent.click(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(queryState("featured-businesses").refetch).toHaveBeenCalledTimes(1);
  });

  it("empresas: vazio legitimo mantem o estado vazio, sem alerta", () => {
    queryState("featured-businesses").data = [];
    renderSurface("business");

    expect(
      screen.getByText("Nenhuma empresa ativa cadastrada nesta comunidade."),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("classificados: falha com lista carregada mantem a lista e avisa stale", () => {
    const state = queryState("featured-classifieds");
    state.isError = true;
    state.data = [
      {
        id: "classified-1",
        titulo: "Bicicleta aro 29",
        category: "esporte",
        price: 900,
        photos: [],
        created_at: "2026-01-01T00:00:00Z",
      },
    ];
    renderSurface("classifieds");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível atualizar os classificados. A lista pode estar desatualizada.",
    );
    expect(screen.getByText("Bicicleta aro 29")).toBeVisible();
  });

  it("discussoes: falha do feed nao vira 'nenhuma discussao publicada'", () => {
    feed.current.isError = true;
    renderSurface("discussions");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar as discussões.");
    expect(screen.queryByText("Nenhuma discussão publicada")).toBeNull();

    fireEvent.click(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(feed.current.refetch).toHaveBeenCalledTimes(1);
  });

  it("eventos: falha da previa nao vira 'nenhum evento publico'", () => {
    queryState("events-preview").isError = true;
    const { container } = renderSurface();

    const panel = container.querySelector("#eventos") as HTMLElement;
    expect(panel).not.toBeNull();
    const alert = within(panel).getByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar os eventos.");
    expect(
      within(panel).queryByText("Nenhum evento público nesta comunidade"),
    ).toBeNull();

    fireEvent.click(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(queryState("events-preview").refetch).toHaveBeenCalledTimes(1);
  });

  it("stats: erro sem dado mostra desconhecido, nao zero afirmado", () => {
    queryState("territory-stats").isError = true;
    renderSurface("business");

    expect(screen.getAllByText("— locais").length).toBeGreaterThan(0);
    expect(screen.queryByText("0 locais")).toBeNull();
  });
});
