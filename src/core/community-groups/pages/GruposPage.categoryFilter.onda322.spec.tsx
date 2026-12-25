import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadMore = vi.fn();
const gruposState = vi.hoisted(() => ({
  groups: [] as Array<Record<string, unknown>>,
  totalCount: 0,
  hasMore: false,
  isLoading: false,
  isLoadingMore: false,
}));

vi.mock("@/core/community-groups/hooks/useGrupos", () => ({
  useGrupos: () => ({
    groups: gruposState.groups,
    totalCount: gruposState.totalCount,
    hasMore: gruposState.hasMore,
    isLoading: gruposState.isLoading,
    isLoadingMore: gruposState.isLoadingMore,
    loadMore,
    searchQuery: "",
    tab: "todos",
    sortBy: "recentes",
    setSortBy: vi.fn(),
    showCreate: false,
    creating: false,
    newGroup: {},
    setSearchQuery: vi.fn(),
    setTab: vi.fn(),
    setShowCreate: vi.fn(),
    updateNewGroup: vi.fn(),
    handleCreate: vi.fn(),
    handleJoin: vi.fn(),
  }),
}));

vi.mock("@/core/routing/hooks/useHomeCommunityHref", () => ({
  useHomeCommunityHref: () => "/comunidade",
}));

vi.mock("@/core/community-experience/access", () => ({
  CommunityPortalGate: () => <div>gate</div>,
  useCommunityAccess: () => ({
    isLoading: false,
    can: { join_group: true, create_group: true },
  }),
}));

vi.mock("@/core/routing/components/TerritorialLayout", () => ({
  useTerritorialContext: () => ({ resolved: null, activeMemberIds: [] }),
}));

vi.mock("@/core/community-experience/utils/communityRouteTerritory", () => ({
  resolveCommunityRouteDefaultLocationId: () => "loc-1",
  resolveCommunityRouteTerritoryFilter: () => ({ scope: "none" }),
}));

vi.mock("@/shared/hooks/useInfiniteScroll", () => ({
  useInfiniteScroll: () => ({ sentinelRef: { current: null } }),
}));

vi.mock("@/shared/components/grupos/GruposHeader", () => ({
  GruposHeader: () => <div>header</div>,
}));
vi.mock("@/shared/components/grupos/GruposSearch", () => ({
  GruposSearch: () => <div>search</div>,
}));
vi.mock("@/shared/components/grupos/GruposTabs", () => ({
  GruposTabs: () => <div>tabs</div>,
}));
vi.mock("@/shared/components/grupos/GruposList", () => ({
  GruposList: ({
    groups,
    isLoading,
  }: {
    groups: unknown[];
    isLoading: boolean;
  }) => (
    <div data-testid="grupos-list">
      {isLoading
        ? "carregando"
        : groups.length === 0
          ? "Nenhum grupo encontrado"
          : `${groups.length} grupos`}
    </div>
  ),
}));
vi.mock("@/shared/components/grupos/CreateGroupDialog", () => ({
  CreateGroupDialog: () => null,
}));

import GruposPage from "./GruposPage";

function group(id: string, category: string, isMember = false) {
  return {
    id,
    name: `Grupo ${id}`,
    description: "",
    category,
    members_count: 3,
    created_at: "2026-12-01T00:00:00Z",
    is_member: isMember,
    is_private: false,
    location_id: "loc-1",
  };
}

describe("GruposPage filtro de categoria (onda 322B)", () => {
  beforeEach(() => {
    loadMore.mockClear();
    gruposState.groups = [group("1", "geral", true)];
    gruposState.totalCount = 45;
    gruposState.hasMore = true;
    gruposState.isLoading = false;
    gruposState.isLoadingMore = false;
  });

  it("oferece categorias da taxonomia mesmo sem grupo carregado nelas", () => {
    render(<GruposPage embedded />);
    // "Esportes" existe na taxonomia, mas nenhum grupo carregado é dessa
    // categoria: o chip precisa existir para a categoria ser alcançável.
    expect(screen.getByRole("button", { name: /Esportes/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Moradia/ })).toBeTruthy();
  });

  it("categoria ativa com páginas restantes carrega mais em vez de afirmar vazio", () => {
    render(<GruposPage embedded />);
    fireEvent.click(screen.getByRole("button", { name: /Esportes/ }));
    expect(loadMore).toHaveBeenCalled();
    expect(screen.getByTestId("grupos-list").textContent).not.toContain(
      "Nenhum grupo encontrado",
    );
  });

  it("contadores derivados da página carregada são marcados como parciais", () => {
    render(<GruposPage embedded />);
    // 1 grupo carregado (membro e aberto), mas totalCount=45 com hasMore:
    // "meus"/"abertos"/"participando" não podem afirmar 1 como total.
    expect(screen.getAllByText("1+").length).toBeGreaterThanOrEqual(2);
  });

  it("sem páginas restantes, vazio da categoria é afirmado e contador é exato", () => {
    gruposState.hasMore = false;
    gruposState.totalCount = 1;
    render(<GruposPage embedded />);
    fireEvent.click(screen.getByRole("button", { name: /Esportes/ }));
    expect(loadMore).not.toHaveBeenCalled();
    expect(screen.getByTestId("grupos-list").textContent).toContain(
      "Nenhum grupo encontrado",
    );
    expect(screen.queryByText("1+")).toBeNull();
  });
});
