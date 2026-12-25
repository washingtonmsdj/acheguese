import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 287B — overview da comunidade como consumidor de eventos:
// erro de leitura (getEventsPage propagando) renderiza alerta + retry
// na prévia "Próximos eventos", nunca o estado vazio "nenhum evento".

const eventsQuery = vi.hoisted(() => ({
  current: {
    data: undefined as
      | { items: unknown[]; totalCount: number; hasMore: boolean; nextPage: null }
      | undefined,
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: vi.fn(),
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey: unknown[] }) =>
    options.queryKey[1] === "events-preview"
      ? eventsQuery.current
      : {
          data: undefined,
          isLoading: false,
          isError: false,
          isRefetching: false,
          refetch: vi.fn(),
        },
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

const event = {
  id: "event-1",
  title: "Feira do bairro",
  category: "comunitario",
  date: "2099-01-01T12:00:00.000Z",
  location: "Praça central",
};

function renderSurface() {
  return render(
    <MemoryRouter>
      <CommunityOverviewSurface
        territoryName="Pituba"
        territoryFilter={{ scope: "location", location_id: "location-pituba" }}
        onRequireLogin={vi.fn()}
        loginHref="/login"
      />
    </MemoryRouter>,
  );
}

describe("CommunityOverviewSurface eventos — erro != vazio", () => {
  beforeEach(() => {
    eventsQuery.current = {
      data: undefined,
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: vi.fn(),
    };
  });

  it("falha mostra alerta + retry, nao 'nenhum evento'", () => {
    eventsQuery.current.isError = true;
    const { container } = renderSurface();

    const panel = container.querySelector("#eventos") as HTMLElement;
    expect(panel).not.toBeNull();
    const alert = within(panel).getByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar os eventos. Isso não significa que a lista esteja vazia.",
    );
    expect(
      within(panel).queryByText("Nenhum evento público nesta comunidade"),
    ).toBeNull();

    fireEvent.click(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(eventsQuery.current.refetch).toHaveBeenCalledTimes(1);
  });

  it("vazio legitimo mantem o estado vazio, sem alerta", () => {
    eventsQuery.current.data = {
      items: [],
      totalCount: 0,
      hasMore: false,
      nextPage: null,
    };
    const { container } = renderSurface();

    const panel = container.querySelector("#eventos") as HTMLElement;
    expect(
      within(panel).getByText("Nenhum evento público nesta comunidade"),
    ).toBeVisible();
    expect(within(panel).queryByRole("alert")).toBeNull();
  });

  it("falha com lista carregada mantem a lista e avisa", () => {
    eventsQuery.current.isError = true;
    eventsQuery.current.data = {
      items: [event],
      totalCount: 1,
      hasMore: false,
      nextPage: null,
    };
    const { container } = renderSurface();

    const panel = container.querySelector("#eventos") as HTMLElement;
    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "Não foi possível atualizar os eventos. A lista pode estar desatualizada.",
    );
    expect(within(panel).getByText("Feira do bairro")).toBeVisible();
  });
});
