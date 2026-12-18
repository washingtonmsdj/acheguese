import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286B (Comunidade/Achados): o feed só disparava um toast em erro e
// depois afirmava "Nenhum item publicado ainda" (erro = vazio); erro ao
// carregar a próxima página sumia sem retry; e a busca (client-side, só
// sobre páginas carregadas) afirmava ausência mesmo com mais páginas por
// carregar.

const mocks = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  navigate: vi.fn(),
  refetch: vi.fn(),
  fetchNextPage: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: () => mocks.query,
}));
vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
  useOutletContext: () => null,
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/routing/hooks", () => ({
  useAppUrls: () => ({
    community: {
      lostAndFound: "/achados-perdidos",
      lostAndFoundDetail: (id: string) => `/achados-perdidos/${id}`,
      newLostAndFound: "/achados-perdidos/novo",
    },
  }),
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({ findById: vi.fn(async () => null) }),
}));
vi.mock("@/core/community-experience/access", () => ({
  CommunityPortalGate: () => null,
  useCommunityAccess: () => ({
    isLoading: false,
    can: { view_member_feed: true, create_post: true },
  }),
}));
vi.mock("@/core/location/hooks/useUserTerritory", () => ({
  useUserTerritory: () => ({ homeDistrict: null, homeCity: null }),
}));
vi.mock("@/core/community-experience/utils/communityRouteTerritory", () => ({
  resolveCommunityRouteTerritoryFilter: () => ({
    scope: "location",
    location_id: "loc-1",
  }),
}));
vi.mock("@/shared/hooks/useInfiniteScroll", () => ({
  useInfiniteScroll: () => ({ sentinelRef: { current: null } }),
}));
vi.mock("@/core/community-lost-found/services", () => ({
  lostFoundService: { getPostsPage: vi.fn() },
}));
vi.mock("@/shared/utils/queryClient", () => ({
  QUERY_KEYS: { community: { lostFound: (filters: unknown) => ["lost-found", filters] } },
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: () => null,
}));
vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: Record<string, unknown>) => (
      <div {...props}>{children as React.ReactNode}</div>
    ),
  },
}));

import AchadosPerdidosPage from "@/core/community-lost-found/pages/AchadosPerdidosPage";

const item = {
  id: "lf-1",
  autor_id: "autor-1",
  tipo: "perdido",
  titulo: "Chaveiro azul",
  descricao: "Perdi perto da praça",
  categoria: "chaves",
  imagens: [],
  location_id: null,
  data_perdido: "2026-12-17",
  resolvido: false,
  created_at: "2026-12-17T12:00:00.000Z",
  updated_at: "2026-12-17T12:00:00.000Z",
};

function setQuery(overrides: Record<string, unknown>) {
  mocks.query = {
    data: undefined,
    isLoading: false,
    isError: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    hasNextPage: false,
    refetch: mocks.refetch,
    fetchNextPage: mocks.fetchNextPage,
    ...overrides,
  };
}

describe("onda 286B: feed de achados/perdidos erro ≠ vazio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("erro inicial mostra erro+retry, não 'nenhum item publicado'", () => {
    setQuery({ isError: true });
    render(<AchadosPerdidosPage />);
    expect(
      screen.getByText(/Não foi possível carregar os itens/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Nenhum item publicado ainda/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));
    expect(mocks.refetch).toHaveBeenCalled();
  });

  it("vazio legítimo continua 'nenhum item publicado'", () => {
    setQuery({ data: { pages: [{ items: [], nextCursor: null }] } });
    render(<AchadosPerdidosPage />);
    expect(screen.getByText(/Nenhum item publicado ainda/i)).toBeTruthy();
  });

  it("erro na próxima página mantém itens e oferece retry", () => {
    setQuery({
      isError: true,
      isFetchNextPageError: true,
      hasNextPage: true,
      data: { pages: [{ items: [item], nextCursor: { id: "lf-1" } }] },
    });
    render(<AchadosPerdidosPage />);
    expect(screen.getByText("Chaveiro azul")).toBeTruthy();
    expect(
      screen.getByText(/Não foi possível carregar mais itens/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));
    expect(mocks.fetchNextPage).toHaveBeenCalled();
  });

  it("busca no servidor sem resultado não afirma ausência de publicados", () => {
    // Onda 308B: busca é da consulta (debounce 250ms), não da página
    // carregada; página vazia da busca é "nenhum corresponde", nunca
    // "nenhum publicado ainda".
    vi.useFakeTimers();
    try {
      setQuery({
        hasNextPage: false,
        data: { pages: [{ items: [], nextCursor: null }] },
      });
      render(<AchadosPerdidosPage />);
      fireEvent.change(screen.getByPlaceholderText(/Buscar itens/i), {
        target: { value: "guarda-chuva" },
      });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(
        screen.getByText(/Nenhum item corresponde à busca/i),
      ).toBeTruthy();
      expect(screen.queryByText(/Nenhum item publicado ainda/i)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
