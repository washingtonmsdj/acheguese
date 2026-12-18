import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 314B (Comunidade-2/Q&A): erro ao carregar a próxima página (ou ao
// revalidar) fazia a página trocar a lista já carregada pela tela de erro
// total — as perguntas sumiam da tela por uma falha de paginação, e o
// "Tentar novamente" chamava refetch (recarrega todas as páginas) em vez
// de retomar a página que falhou. Mesmo padrão corrigido em Achados &
// Perdidos na 286B; o Q&A ficou de fora.

const mocks = vi.hoisted(() => ({
  hook: {} as Record<string, unknown>,
  refetch: vi.fn(),
  retryNextPage: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useOutletContext: () => null,
}));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/core/routing/hooks", () => ({
  useAppUrls: () => ({ community: { newRecommendation: "/perguntar/nova" } }),
}));
vi.mock("@/core/community-recommendations/hooks/useRecomendacoes", () => ({
  useRecomendacoes: () => mocks.hook,
}));
vi.mock("@/shared/components/recomendacoes/CategoryFilters", () => ({
  CategoryFilters: () => null,
}));
vi.mock("@/core/community-recommendations/components/QuestionsList", () => ({
  QuestionsList: ({
    questions,
  }: {
    questions: Array<{ id: string; titulo: string }>;
  }) => (
    <div>
      {questions.map((q) => (
        <p key={q.id}>{q.titulo}</p>
      ))}
    </div>
  ),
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

import RecomendacoesPage from "./RecomendacoesPage";

const question = { id: "q1", titulo: "Onde compro gás no bairro?" };

function setHook(overrides: Record<string, unknown>) {
  mocks.hook = {
    questions: [],
    loading: false,
    initialLoading: false,
    hasMore: false,
    sentinelRef: { current: null },
    isError: false,
    isFetchNextPageError: false,
    error: null,
    refetch: mocks.refetch,
    retryNextPage: mocks.retryNextPage,
    ...overrides,
  };
}

describe("onda 314B: Q&A erro de paginação não apaga a lista", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("erro na próxima página mantém perguntas e retoma a página que falhou", () => {
    setHook({
      questions: [question],
      hasMore: true,
      isError: true,
      isFetchNextPageError: true,
    });
    render(<RecomendacoesPage />);
    expect(screen.getByText(question.titulo)).toBeTruthy();
    expect(
      screen.getByText(/Não foi possível carregar mais perguntas/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));
    expect(mocks.retryNextPage).toHaveBeenCalledTimes(1);
    expect(mocks.refetch).not.toHaveBeenCalled();
  });

  it("erro inicial sem perguntas continua tela de erro com refetch", () => {
    setHook({ questions: [], isError: true });
    render(<RecomendacoesPage />);
    expect(
      screen.getByText(/Nao foi possivel carregar as perguntas/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
    expect(mocks.retryNextPage).not.toHaveBeenCalled();
  });

  it("sem erro, lista renderiza sem bloco de erro", () => {
    setHook({ questions: [question] });
    render(<RecomendacoesPage />);
    expect(screen.getByText(question.titulo)).toBeTruthy();
    expect(screen.queryByText(/Não foi possível/i)).toBeNull();
  });
});
