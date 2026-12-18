import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 285B — overview da comunidade como consumidor de grupos:
// erro de leitura (getGroupsPage propagando desde a 284B) renderiza
// alerta + retry nas duas superficies (vista "groups" e aba Grupos do
// feed), nunca o estado vazio "nenhum grupo".

const groupsQuery = vi.hoisted(() => ({
  current: {
    data: undefined as
      | { items: unknown[]; totalCount: number; hasMore: boolean; nextOffset: null }
      | undefined,
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: vi.fn(),
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey: unknown[] }) =>
    options.queryKey[1] === "groups"
      ? groupsQuery.current
      : { data: undefined, isLoading: false, isError: false, refetch: vi.fn() },
}));

vi.mock("@/core/community-feed/hooks/useCommunityFeed", () => ({
  useCommunityFeedSimple: () => ({
    posts: [],
    isLoading: false,
    isError: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    loadMore: vi.fn(),
  }),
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

const group = {
  id: "group-1",
  name: "Avisos da Santa Cruz",
  description: null,
  category: "avisos",
  members_count: 3,
  created_at: "2026-01-01T00:00:00Z",
  created_by: "profile-1",
};

function renderSurface(activeView?: "groups") {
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

describe("CommunityOverviewSurface grupos — erro != vazio", () => {
  beforeEach(() => {
    groupsQuery.current = {
      data: undefined,
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: vi.fn(),
    };
  });

  it("vista groups: falha mostra alerta + retry, nao 'nenhum grupo'", () => {
    groupsQuery.current.isError = true;
    renderSurface("groups");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar os grupos. Isso não significa que a lista esteja vazia.",
    );
    expect(screen.queryByText("Nenhum grupo ativo")).toBeNull();

    fireEvent.click(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(groupsQuery.current.refetch).toHaveBeenCalledTimes(1);
  });

  it("vista groups: vazio legitimo mantem o estado vazio, sem alerta", () => {
    groupsQuery.current.data = {
      items: [],
      totalCount: 0,
      hasMore: false,
      nextOffset: null,
    };
    renderSurface("groups");

    expect(screen.getByText("Nenhum grupo ativo")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("vista groups: falha com lista carregada mantem a lista e avisa", () => {
    groupsQuery.current.isError = true;
    groupsQuery.current.data = {
      items: [group],
      totalCount: 1,
      hasMore: false,
      nextOffset: null,
    };
    renderSurface("groups");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível atualizar os grupos. A lista pode estar desatualizada.",
    );
    expect(screen.getByText("Avisos da Santa Cruz")).toBeVisible();
  });

  it("aba Grupos do feed: falha mostra alerta + retry no preview", () => {
    groupsQuery.current.isError = true;
    const { container } = renderSurface();

    const primary = within(
      container.querySelector("#community-primary-content") as HTMLElement,
    );
    fireEvent.click(primary.getByRole("button", { name: "Grupos" }));

    const panel = container.querySelector("#feed-groups-tab") as HTMLElement;
    expect(panel).not.toBeNull();
    const alert = within(panel).getByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar os grupos.");
    expect(
      within(panel).queryByText("Nenhum grupo ativo neste território."),
    ).toBeNull();

    fireEvent.click(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(groupsQuery.current.refetch).toHaveBeenCalledTimes(1);
  });
});
