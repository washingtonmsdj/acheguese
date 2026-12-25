import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { CommunityOverviewSurface } from "./CommunityOverviewSurface";

const launchScopeControl = vi.hoisted(() => ({ allEnabled: false }));

vi.mock("@/app/config/launchScope", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/app/config/launchScope")>();
  return {
    ...actual,
    isLaunchSurfaceEnabled: (
      surface: Parameters<typeof actual.isLaunchSurfaceEnabled>[0],
    ) =>
      launchScopeControl.allEnabled
        ? true
        : actual.isLaunchSurfaceEnabled(surface),
  };
});

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isLoading: false }),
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

describe("CommunityOverviewSurface navigation", () => {
  it("keeps the other parts of the neighborhood behind one readable menu", () => {
    const { container } = render(
      <MemoryRouter>
        <CommunityOverviewSurface
          territoryName="Pituba"
          territoryFilter={{
            scope: "location",
            location_id: "location-pituba",
          }}
          onRequireLogin={vi.fn()}
          loginHref="/login"
        />
      </MemoryRouter>,
    );

    expect(
      container.querySelector('[data-community-sections-menu="true"]'),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Outras partes do bairro" }),
    );
    const menu = container.querySelector(
      '[data-community-sections-menu="true"]',
    );

    // Launch scope atual: feed (sem surface), empresas (active) e mapa
    // (capacidade horizontal active); os demais seguem paused e fora do menu.
    for (const key of ["feed", "business", "map"]) {
      const item = menu?.querySelector(`[data-community-nav-item="${key}"]`);
      expect(item).not.toBeNull();
      expect(item?.className).toContain("min-h-12");
      expect(item?.className).toContain("text-base");
    }
  });

  it("keeps posts, groups and discussions as separate in-place feed contexts", () => {
    const onViewChange = vi.fn();
    const { container } = render(
      <MemoryRouter>
        <CommunityOverviewSurface
          territoryName="Pituba"
          territoryFilter={{
            scope: "location",
            location_id: "location-pituba",
          }}
          onRequireLogin={vi.fn()}
          loginHref="/login"
          canCreatePost
          onViewChange={onViewChange}
        />
      </MemoryRouter>,
    );

    const primaryContent = container.querySelector(
      "#community-primary-content",
    );
    expect(primaryContent).not.toBeNull();
    const primary = within(primaryContent as HTMLElement);

    expect(
      primary.getByRole("textbox", { name: /criar publicação em pituba/i }),
    ).toBeVisible();

    expect(primary.getByRole("button", { name: "Mural" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      primary.getByRole("combobox", { name: "Ordenar publicações" }),
    ).toHaveValue("popular");
    expect(
      container.querySelector('[data-community-feed-discovery="true"]'),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Grupos da comunidade" }),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Discussões em alta" }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: "Sobre Pituba" })).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Álbuns da comunidade" }),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Regras da comunidade" }),
    ).toBeNull();

    fireEvent.click(primary.getByRole("button", { name: "Grupos" }));
    expect(
      container.querySelector('[data-community-feed-context-panel="groups"]'),
    ).toBeVisible();
    expect(
      primary.getByRole("textbox", { name: /criar publicação em pituba/i }),
    ).toBeVisible();
    expect(
      within(
        container.querySelector(
          '[data-community-feed-context-panel="groups"]',
        ) as HTMLElement,
      ).getByRole("link", { name: "Ver todos" }),
    ).toHaveAttribute("href", "/comunidade/ba/salvador/pituba/grupos");
    expect(onViewChange).not.toHaveBeenCalled();

    fireEvent.click(primary.getByRole("button", { name: "Conversas" }));
    expect(
      container.querySelector(
        '[data-community-feed-context-panel="discussions"]',
      ),
    ).toBeVisible();
    expect(
      primary.getByRole("textbox", { name: /criar publicação em pituba/i }),
    ).toBeVisible();
    expect(onViewChange).not.toHaveBeenCalled();
  });

  it("uses posts, groups and discussions as contextual feed tabs instead of route destinations", () => {
    const onViewChange = vi.fn();
    const { container } = render(
      <MemoryRouter initialEntries={["/comunidade/ba/salvador/pituba"]}>
        <CommunityOverviewSurface
          territoryName="Pituba"
          territoryFilter={{
            scope: "location",
            location_id: "location-pituba",
          }}
          onRequireLogin={vi.fn()}
          loginHref="/login"
          onViewChange={onViewChange}
        />
      </MemoryRouter>,
    );

    const primaryContent = container.querySelector(
      "#community-primary-content",
    );
    expect(primaryContent).not.toBeNull();
    const primary = within(primaryContent as HTMLElement);

    expect(primary.getByRole("button", { name: "Mural" })).toHaveAttribute(
      "aria-controls",
      "community-feed-context-panel",
    );
    expect(primary.queryByRole("button", { name: "Para você" })).toBeNull();
    expect(primary.queryByRole("button", { name: "Perguntas" })).toBeNull();
    expect(primary.getByRole("button", { name: "Grupos" })).toHaveAttribute(
      "aria-controls",
      "community-feed-context-panel",
    );
    expect(primary.getByRole("button", { name: "Conversas" })).toHaveAttribute(
      "aria-controls",
      "community-feed-context-panel",
    );

    fireEvent.click(primary.getByRole("button", { name: "Grupos" }));
    expect(primary.getByRole("button", { name: "Grupos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      container.querySelector('[data-community-feed-context-panel="groups"]'),
    ).toBeVisible();
    expect(onViewChange).not.toHaveBeenCalled();

    fireEvent.click(primary.getByRole("button", { name: "Conversas" }));
    expect(primary.getByRole("button", { name: "Conversas" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      container.querySelector(
        '[data-community-feed-context-panel="discussions"]',
      ),
    ).toBeVisible();
    expect(onViewChange).not.toHaveBeenCalled();
  });

  it("exposes every enabled community section and keeps paused sections hidden", () => {
    const { container } = render(
      <MemoryRouter>
        <CommunityOverviewSurface
          territoryName="Pituba"
          territoryFilter={{
            scope: "location",
            location_id: "location-pituba",
          }}
          onRequireLogin={vi.fn()}
          loginHref="/login"
        />
      </MemoryRouter>,
    );

    // Secoes habilitadas no launch scope atual vivem na nav primaria.
    fireEvent.click(
      screen.getByRole("button", { name: "Outras partes do bairro" }),
    );
    expect(
      container.querySelector('[data-community-nav-item="business"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-community-nav-item="map"]'),
    ).toHaveAttribute("href", "/mapa");

    // Modulos paused nao aparecem como item de navegacao em nenhuma faixa.
    for (const key of [
      "services",
      "classifieds",
      "gastronomy",
      "events",
      "communication",
    ]) {
      expect(
        container.querySelector(`[data-community-nav-item="${key}"]`),
      ).toBeNull();
    }
    expect(screen.queryByText("Achados")).toBeNull();
  });

  it("closes the mobile sections menu after navigating to a module", () => {
    // Cenario de ativacao: com as surfaces habilitadas o menu de secoes
    // existe e navegar por um modulo fecha o menu.
    launchScopeControl.allEnabled = true;
    try {
      render(
        <MemoryRouter
          initialEntries={["/comunidade/ba/salvador/pituba/empresas"]}
        >
          <CommunityOverviewSurface
            territoryName="Pituba"
            territoryFilter={{
              scope: "location",
              location_id: "location-pituba",
            }}
            onRequireLogin={vi.fn()}
            loginHref="/login"
            activeSection="business"
          >
            <div>Empresas da comunidade</div>
          </CommunityOverviewSurface>
        </MemoryRouter>,
      );

      const sectionsTrigger = document.querySelector(
        '[data-community-sections-trigger="true"]',
      );
      expect(sectionsTrigger).not.toBeNull();
      fireEvent.click(sectionsTrigger as HTMLElement);
      const sectionsMenu = document.querySelector(
        '[data-community-sections-menu="true"]',
      );
      expect(sectionsMenu).not.toBeNull();
      expect(sectionsMenu).toBeVisible();

      const classifiedsLink = sectionsMenu?.querySelector(
        '[data-community-nav-item="classifieds"]',
      );
      expect(classifiedsLink).not.toBeNull();
      fireEvent.click(classifiedsLink as HTMLElement);
      expect(
        document.querySelector('[data-community-sections-menu="true"]'),
      ).toBeNull();
    } finally {
      launchScopeControl.allEnabled = false;
    }
  });

  it("shows the real-data business preview without fixture fallback", () => {
    render(
      <MemoryRouter
        initialEntries={["/comunidade/ba/salvador/pituba?view=business"]}
      >
        <CommunityOverviewSurface
          territoryName="Pituba"
          territoryFilter={{
            scope: "location",
            location_id: "location-pituba",
          }}
          onRequireLogin={vi.fn()}
          loginHref="/login"
          activeView="business"
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Empresas da comunidade" }),
    ).toBeVisible();
    expect(
      screen.getByText("Nenhuma empresa ativa cadastrada nesta comunidade."),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /ver todas as empresas/i }),
    ).toHaveAttribute("href", "/empresas");
    expect(screen.queryByRole("button", { name: /^grupos$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^conversas$/i })).toBeNull();
  });

  it("gives members the same tabs, switching the page view", () => {
    const onViewChange = vi.fn();
    render(
      <MemoryRouter>
        <CommunityOverviewSurface
          territoryName="Pituba"
          territoryFilter={{
            scope: "location",
            location_id: "location-pituba",
          }}
          onRequireLogin={vi.fn()}
          loginHref="/login"
          mode="member"
          activeView="feed"
          onViewChange={onViewChange}
        >
          <div>mural do morador</div>
        </CommunityOverviewSurface>
      </MemoryRouter>,
    );

    expect(screen.getByText("mural do morador")).toBeVisible();
    const tabs = within(
      screen.getByRole("group", { name: "Partes da comunidade" }),
    );
    expect(tabs.getByRole("button", { name: "Mural" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(tabs.getByRole("button", { name: "Grupos" }));
    expect(onViewChange).toHaveBeenLastCalledWith("groups");
    fireEvent.click(tabs.getByRole("button", { name: "Conversas" }));
    expect(onViewChange).toHaveBeenLastCalledWith("discussions");
  });
});
