/**
 * Onda 333B — histórico da busca global honesto.
 *
 * Defeitos na base:
 * - termo impesquisável ("%%%", "___") entrava no histórico e voltava
 *   como chip "Buscas recentes", embora nenhum bucket possa casá-lo
 *   (o SSOT de saneamento o reduz a "" e os buckets falham fechado);
 * - sugestões estáticas duplicavam termos já no histórico (o mesmo
 *   chip em "Buscas recentes" e em "Sugestões");
 * - o hook gravava o termo no debounce mesmo sem busca executável
 *   (busca desabilitada enquanto o território resolve, ou nenhum
 *   bucket autorizado): histórico afirmava uma busca que não houve.
 */
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useGlobalSearch } from "../../hooks/useGlobalSearch";
import { SearchService } from "../SearchService";

// Domínios dos providers não são exercitados aqui (search é spy);
// mocks evitam arrastar Supabase/serviços reais no import do SSOT.
vi.mock("@/core/community-experience/services/CommunityEntityLinkService", () => ({
  CommunityEntityLinkService: { listActiveByCommunity: vi.fn() },
}));
vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
  trackPerformance: vi.fn(),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/core/business", () => ({
  BusinessService: { getBusinessesList: vi.fn() },
}));
vi.mock(
  "@/core/community-experience/services/CommunityExperienceService",
  () => ({
    CommunityExperienceService: { searchPublicCommunities: vi.fn() },
  }),
);
vi.mock("@/core/classifieds/services", () => ({
  ClassifiedUrlService: { buildPublicUrl: vi.fn() },
  searchClassifieds: vi.fn(),
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { searchProfessionals: vi.fn() },
}));
vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: { getCanonicalUrlFromTarget: vi.fn() },
}));
vi.mock("@/core/posts/services", () => ({ searchPublicPosts: vi.fn() }));
vi.mock("@/core/community-events", () => ({
  eventsReadService: { getEventsPage: vi.fn() },
}));
vi.mock("@/core/community-events/routes/eventPublicRoutes", () => ({
  eventPublicRoutes: { detail: vi.fn() },
}));
vi.mock("@/core/work-opportunities", () => ({
  WorkOpportunitiesService: { listPublicOpportunityCards: vi.fn() },
}));

const EMPTY_RESULTS = {
  documents: [],
  communities: [],
  businesses: [],
  professionals: [],
  opportunities: [],
  classifieds: [],
  events: [],
  posts: [],
  coupons: [],
  total: 0,
};

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("histórico da busca global (onda 333B)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.spyOn(SearchService, "search").mockResolvedValue(EMPTY_RESULTS);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("termo impesquisável não entra no histórico nem volta do storage", () => {
    SearchService.saveSearchHistory("%%%", "global");
    SearchService.saveSearchHistory("___", "global");
    expect(SearchService.getSearchHistory("global")).toEqual([]);

    // Formato atual (term+savedAt): impesquisável é podado, válido fica.
    // Array legado de strings, sem savedAt comprovável, é descartado.
    localStorage.setItem(
      "search_history",
      JSON.stringify([
        { term: "%%%", savedAt: Date.now() },
        { term: "pizza", savedAt: Date.now() },
        { term: "(((", savedAt: Date.now() },
      ]),
    );
    expect(SearchService.getSearchHistory("global")).toEqual(["pizza"]);

    SearchService.saveSearchHistory("farmácia", "global");
    expect(SearchService.getSearchHistory("global")).toEqual([
      "farmácia",
      "pizza",
    ]);
  });

  it("sugestões não duplicam termos já no histórico (acento/caixa)", () => {
    expect(
      SearchService.getSearchSuggestions(
        ["businesses"],
        ["Farmácia", "RESTAURANTES"],
      ),
    ).toEqual(["salao de beleza", "pet shop"]);

    // Sem histórico, sugestões idênticas às da base.
    expect(SearchService.getSearchSuggestions(["businesses"])).toEqual([
      "restaurantes",
      "salao de beleza",
      "pet shop",
      "farmacia",
    ]);
  });

  it("hook não grava histórico sem busca executável; grava ao habilitar", () => {
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useGlobalSearch(
          "pizza",
          {},
          { enabled, providerBuckets: ["businesses"] },
        ),
      { wrapper, initialProps: { enabled: false } },
    );

    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current.history).toEqual([]);
    expect(SearchService.getSearchHistory("global")).toEqual([]);

    rerender({ enabled: true });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current.history).toEqual(["pizza"]);
  });

  it("hook sem bucket autorizado não grava histórico", () => {
    const { result } = renderHook(
      () => useGlobalSearch("pizza", {}, { providerBuckets: [] }),
      { wrapper },
    );

    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current.history).toEqual([]);
    expect(SearchService.getSearchHistory("global")).toEqual([]);
  });
});
