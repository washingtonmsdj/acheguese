import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BuscaPage from "../BuscaPage";

const mocks = vi.hoisted(() => ({
  isProductModuleEnabled: vi.fn(),
  useGlobalSearch: vi.fn(),
  navigateToBusiness: vi.fn(),
  setQuery: vi.fn(),
  updateFilters: vi.fn(),
  getActiveSearchProviderBuckets: vi.fn(),
}));

vi.mock("@/shared/config/lifecycleRegistry", () => ({
  isProductModuleEnabled: mocks.isProductModuleEnabled,
  // A fachada launchScope tambem le as capabilities da plataforma;
  // no registry real todas estao ativas.
  isPlatformCapabilityEnabled: () => true,
}));

vi.mock("@/app/config/searchProviderScope", () => ({
  getActiveSearchProviderBuckets: () => mocks.getActiveSearchProviderBuckets(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: null }),
}));

vi.mock("@/core/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({
    navigateToBusiness: mocks.navigateToBusiness,
  }),
}));

vi.mock("@/core/location/hooks/useModuleTerritoryFilter", () => ({
  useModuleTerritoryFilter: () => ({
    resolvedLocationIds: ["loc-pituba"],
    territoryFilter: {
      scope: "location",
      location_id: "loc-pituba",
    },
    displayLabel: "Pituba",
    location: {
      id: "loc-pituba",
      name: "Pituba",
      type: "district",
    },
    centerCoords: {
      latitude: -13.003,
      longitude: -38.458,
    },
    isLoading: false,
  }),
}));

vi.mock("@/core/routing/hooks/useResolveTerritoryFromUrl", () => ({
  TERRITORY_RESOLVE_STATUS: {
    IDLE: "idle",
    LOADING: "loading",
    RESOLVED_LOCATION: "resolved_location",
    RESOLVED_GROUP: "resolved_group",
    NOT_FOUND: "not_found",
    INACTIVE: "inactive",
    RESTRICTED: "restricted",
    ERROR: "error",
  },
  useResolveTerritoryFromUrl: () => ({
    status: "resolved_location",
    resolved: {
      kind: "location",
      location: {
        id: "loc-pituba",
        name: "Pituba",
        type: "district",
      },
    },
    error: null,
  }),
}));

vi.mock("@/core/search/hooks/useGlobalSearch", () => ({
  useGlobalSearch: mocks.useGlobalSearch,
}));

vi.mock("@/app/components/territory-vivo/TerritoryMapPreview", () => ({
  default: ({
    featuredResult,
    markers = [],
    onMarkerClick,
  }: {
    featuredResult?: {
      href: string;
      actionLabel?: string;
    };
    markers?: Array<{ id: string }>;
    onMarkerClick?: (id: string) => void;
  }) => (
    <>
      {featuredResult ? (
        <a href={featuredResult.href}>
          {featuredResult.actionLabel ?? "Ver resultado"}
        </a>
      ) : null}
      {markers.map((marker) => (
        <button
          key={marker.id}
          type="button"
          onClick={() => onMarkerClick?.(marker.id)}
        >
          {"Abrir marcador " + marker.id}
        </button>
      ))}
    </>
  ),
}));


function renderPage(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/:state/:city/:territorySlug/busca" element={<BuscaPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}


function mockResults(overrides: Record<string, unknown>) {
  mocks.useGlobalSearch.mockImplementation(
    (initialQuery, initialFilters, options) => ({
      query: initialQuery,
      setQuery: mocks.setQuery,
      updateFilters: mocks.updateFilters,
      results: {
        documents: [], communities: [], businesses: [], professionals: [],
        opportunities: [], classifieds: [], events: [], posts: [],
        coupons: [], total: 0, ...overrides,
      },
      isLoading: false, error: null, clearQuery: vi.fn(),
      suggestions: [], history: [], refetch: vi.fn(), clearHistory: vi.fn(),
      filters: initialFilters, options,
    }),
  );
}

const business = (id: string, name: string) => ({
  id, name, category: "loja", description: "d", logo_url: null,
  location: { name: "Pituba" }, business_city: "Salvador",
  address: { latitude: -13.003, longitude: -38.458 }, rating: 4,
});

describe("BuscaPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getActiveSearchProviderBuckets.mockReturnValue(["businesses"]);
    mocks.isProductModuleEnabled.mockImplementation(
      (surface: string) => surface === "business",
    );
    mocks.useGlobalSearch.mockImplementation(
      (initialQuery, initialFilters, options) => ({
        query: initialQuery,
        setQuery: mocks.setQuery,
        updateFilters: mocks.updateFilters,
        results: {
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
        },
        isLoading: false,
        error: null,
        clearQuery: vi.fn(),
        suggestions: ["restaurantes"],
        history: [],
        refetch: vi.fn(),
        clearHistory: vi.fn(),
        filters: initialFilters,
        options,
      }),
    );
  });

  it("hydrates URL query, applies territory and hides paused launch filters", () => {
    renderPage("/ba/salvador/pituba/busca?q=pizzaria");

    expect(
      screen.getByRole("searchbox", { name: "O que você procura por aqui?" }),
    ).toHaveValue("pizzaria");
    expect(
      screen.queryByRole("button", { name: /Eventos/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Oportunidades/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Educação/i }),
    ).not.toBeInTheDocument();
    expect(mocks.useGlobalSearch).toHaveBeenCalledWith(
      "pizzaria",
      {
        category: "all",
        territoryFilter: {
          scope: "location",
          location_id: "loc-pituba",
        },
      },
      {
        enabled: true,
        providerBuckets: ["businesses"],
      },
    );
  });

  it("keeps the canonical business URL in the featured map result", async () => {
    mocks.useGlobalSearch.mockImplementation(
      (initialQuery, initialFilters, options) => ({
        query: initialQuery,
        setQuery: mocks.setQuery,
        updateFilters: mocks.updateFilters,
        results: {
          documents: [
            {
              id: "business-1",
              type: "business",
              title: "Pizzaria Central",
              subtitle: "restaurant",
              url: "/ba/salvador/pituba/empresas/pizzaria-central",
            },
          ],
          communities: [],
          businesses: [
            {
              id: "business-1",
              name: "Pizzaria Central",
              category: "restaurant",
              description: "Pizza no bairro",
              logo_url: null,
              location: { name: "Pituba" },
              business_city: "Salvador",
              address: {
                latitude: -13.003,
                longitude: -38.458,
              },
              rating: 4.8,
            },
          ],
          professionals: [],
          opportunities: [],
          classifieds: [],
          events: [],
          posts: [],
          coupons: [],
          total: 1,
        },
        isLoading: false,
        error: null,
        clearQuery: vi.fn(),
        suggestions: [],
        history: [],
        refetch: vi.fn(),
        clearHistory: vi.fn(),
        filters: initialFilters,
        options,
      }),
    );

    renderPage("/ba/salvador/pituba/busca?q=pizza");

    expect(
      await screen.findByRole("link", { name: "Ver negócio" }),
    ).toHaveAttribute(
      "href",
      "/ba/salvador/pituba/empresas/pizzaria-central",
    );
  });

  it("opens a Business result marker through canonical navigation", async () => {
    mocks.useGlobalSearch.mockImplementation(
      (initialQuery, initialFilters, options) => ({
        query: initialQuery,
        setQuery: mocks.setQuery,
        updateFilters: mocks.updateFilters,
        results: {
          documents: [
            {
              id: "business-1",
              type: "business",
              title: "Pizzaria Central",
              subtitle: "restaurant",
              url: "/ba/salvador/pituba/empresas/pizzaria-central",
            },
          ],
          communities: [],
          businesses: [
            {
              id: "business-1",
              name: "Pizzaria Central",
              category: "restaurant",
              description: "Pizza no bairro",
              logo_url: null,
              location: { name: "Pituba" },
              business_city: "Salvador",
              address: {
                latitude: -13.003,
                longitude: -38.458,
              },
              rating: 4.8,
            },
          ],
          professionals: [],
          opportunities: [],
          classifieds: [],
          events: [],
          posts: [],
          coupons: [],
          total: 1,
        },
        isLoading: false,
        error: null,
        clearQuery: vi.fn(),
        suggestions: [],
        history: [],
        refetch: vi.fn(),
        clearHistory: vi.fn(),
        filters: initialFilters,
        options,
      }),
    );

    renderPage("/ba/salvador/pituba/busca?q=pizza");

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Abrir marcador business-business-1",
      }),
    );

    expect(mocks.navigateToBusiness).toHaveBeenCalledWith({
      id: "business-1",
    });
  });

  it("does not render stale results from paused providers", () => {
    mocks.useGlobalSearch.mockImplementation(
      (initialQuery, initialFilters, options) => ({
        query: initialQuery,
        setQuery: mocks.setQuery,
        updateFilters: mocks.updateFilters,
        results: {
          documents: [
            {
              id: "community-1",
              type: "community",
              title: "Pituba",
              subtitle: "Comunidade",
              url: "/comunidade/pituba",
            },
            {
              id: "classified-1",
              type: "classified",
              title: "Forno usado",
              subtitle: "Equipamentos",
              url: "/c/abc12345",
            },
          ],
          communities: [],
          businesses: [],
          professionals: [],
          opportunities: [],
          classifieds: [],
          events: [],
          posts: [],
          coupons: [],
          total: 2,
        },
        isLoading: false,
        error: null,
        clearQuery: vi.fn(),
        suggestions: [],
        history: [],
        refetch: vi.fn(),
        clearHistory: vi.fn(),
        filters: initialFilters,
        options,
      }),
    );

    renderPage("/ba/salvador/pituba/busca?q=pizza");

    expect(
      screen.queryByRole("heading", { name: "Comunidades" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Classificados" }),
    ).not.toBeInTheDocument();
  });

  it("erro de busca nao vira vazio: mostra alerta com retry (onda282)", () => {
    const refetch = vi.fn();
    mocks.useGlobalSearch.mockImplementation((initialQuery, initialFilters, options) => ({
      query: initialQuery,
      setQuery: mocks.setQuery,
      updateFilters: mocks.updateFilters,
      results: { documents: [], communities: [], businesses: [], professionals: [], opportunities: [], classifieds: [], events: [], posts: [], coupons: [], total: 0 },
      isLoading: false,
      error: new Error("rede"),
      clearQuery: vi.fn(),
      suggestions: [],
      history: [],
      refetch,
      clearHistory: vi.fn(),
      filters: initialFilters,
      options,
    }));
    renderPage("/ba/salvador/pituba/busca?q=pizza");
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível buscar agora.");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("hides dead controls: no Filtros menu without extra filters, no Limpar/Lista no-ops", () => {
    mockResults({ businesses: [business("b1", "Alfa"), business("b2", "Zeta")], total: 2 });
    renderPage("/ba/salvador/pituba/busca?q=loja");
    // escopo só-negócios: nenhum filtro extra => botão Filtros abriria menu vazio
    expect(screen.queryByRole("button", { name: /Filtros/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Lista/i })).not.toBeInTheDocument();
  });

  it("Limpar appears only with an active filter and resets it", () => {
    mockResults({ businesses: [business("b1", "Alfa")], total: 1 });
    renderPage("/ba/salvador/pituba/busca?q=loja");
    fireEvent.click(screen.getByRole("button", { name: "Negócios" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(screen.queryByRole("button", { name: "Limpar" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sort Nome orders businesses AND document sections; Relevância keeps provider order", () => {
    mocks.getActiveSearchProviderBuckets.mockReturnValue(["businesses", "events"]);
    mockResults({
      businesses: [business("b1", "Zeta Loja"), business("b2", "Alfa Loja")],
      documents: [
        { id: "e1", type: "event", title: "Zebra Fest", subtitle: "show", url: "/e/1" },
        { id: "e2", type: "event", title: "Alfa Fest", subtitle: "show", url: "/e/2" },
      ],
      total: 4,
    });
    const { container } = renderPage("/ba/salvador/pituba/busca?q=fest");
    const text = () => container.textContent ?? "";
    // relevância = ordem do provider
    expect(text().indexOf("Zeta Loja")).toBeLessThan(text().indexOf("Alfa Loja"));
    const selects = container.querySelectorAll("select");
    fireEvent.change(selects[0], { target: { value: "name" } });
    expect(text().indexOf("Alfa Loja")).toBeLessThan(text().indexOf("Zeta Loja"));
    expect(text().indexOf("Alfa Fest")).toBeLessThan(text().indexOf("Zebra Fest"));
  });

  it("relevance does not re-sort professionals by rating on the client", () => {
    mocks.getActiveSearchProviderBuckets.mockReturnValue(["professionals"]);
    const pro = (id: string, name: string, rating: number) => ({
      id, name, category: "pedreiro", neighborhood: "Pituba", city: "Salvador",
      description: "d", logo_url: null, latitude: null, longitude: null,
      rating, total_reviews: 1, target_url: "/p/" + id,
    });
    mockResults({ professionals: [pro("p1", "Primeiro Provider", 3), pro("p2", "Segundo Provider", 5)], total: 2 });
    const { container } = renderPage("/ba/salvador/pituba/busca?q=pedreiro");
    const text = container.textContent ?? "";
    expect(text.indexOf("Primeiro Provider")).toBeLessThan(text.indexOf("Segundo Provider"));
  });

  it("shows error + retry, never 'nenhum resultado', when search fails (onda283b)", () => {
    const refetch = vi.fn();
    mocks.useGlobalSearch.mockImplementation(
      (initialQuery, initialFilters, options) => ({
        query: initialQuery,
        setQuery: mocks.setQuery,
        updateFilters: mocks.updateFilters,
        results: {
          documents: [], communities: [], businesses: [], professionals: [],
          opportunities: [], classifieds: [], events: [], posts: [],
          coupons: [], total: 0, failedBuckets: ["businesses"],
        },
        isLoading: false,
        error: new Error("search unavailable"),
        clearQuery: vi.fn(),
        suggestions: [],
        history: [],
        refetch,
        clearHistory: vi.fn(),
        filters: initialFilters,
        options,
      }),
    );
    renderPage("/ba/salvador/pituba/busca?q=pizzaria");
    expect(screen.getByTestId("busca-erro")).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum resultado/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("pre-flip: colecao Comunidade some pausada e aparece se o registry ativar (onda282)", () => {
    renderPage("/ba/salvador/pituba/busca");
    expect(screen.queryByRole("link", { name: /Comunidade/ })).not.toBeInTheDocument();
  });

  it("pre-flip: com community ativo no registry a colecao aponta p/ URL canonica (onda282)", () => {
    mocks.isProductModuleEnabled.mockImplementation(
      (surface: string) => surface === "business" || surface === "community",
    );
    renderPage("/ba/salvador/pituba/busca");
    expect(screen.getByRole("link", { name: /Comunidade/ })).toHaveAttribute(
      "href",
      "/ba/salvador/pituba/comunidade",
    );
  });

  // Onda 285B: truncamento sinalizado, sem total inventado.
  it("warns results are partial when a bucket was truncated (onda285b)", () => {
    mocks.useGlobalSearch.mockImplementation(
      (initialQuery, initialFilters, options) => ({
        query: initialQuery,
        setQuery: mocks.setQuery,
        updateFilters: mocks.updateFilters,
        results: {
          documents: [],
          communities: [],
          businesses: Array.from({ length: 20 }, (_, index) => ({
            id: `business-${index}`,
            name: `Pizzaria ${index}`,
            category: "restaurant",
            description: "Pizza no bairro",
            logo_url: null,
            location: { name: "Pituba" },
            business_city: "Salvador",
            address: { latitude: -13.003, longitude: -38.458 },
            rating: 4.8,
          })),
          professionals: [],
          opportunities: [],
          classifieds: [],
          events: [],
          posts: [],
          coupons: [],
          total: 20,
          truncatedBuckets: [
            { bucket: "businesses", limit: 20, certainty: "proven" },
          ],
        },
        isLoading: false,
        error: null,
        clearQuery: vi.fn(),
        suggestions: [],
        history: [],
        refetch: vi.fn(),
        clearHistory: vi.fn(),
        filters: initialFilters,
        options,
      }),
    );

    renderPage("/ba/salvador/pituba/busca?q=pizza");

    expect(screen.getByRole("note")).toHaveTextContent(
      "há mais resultados além dos primeiros 20 em Negócios",
    );
    expect(screen.getByText(/Mostrando\s+20 resultados/)).toBeInTheDocument();
  });

  it("truncated with zero visible items is partial, never 'nenhum resultado' (onda285b)", () => {
    mocks.useGlobalSearch.mockImplementation(
      (initialQuery, initialFilters, options) => ({
        query: initialQuery,
        setQuery: mocks.setQuery,
        updateFilters: mocks.updateFilters,
        results: {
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
          truncatedBuckets: [
            { bucket: "businesses", limit: 20, certainty: "possible" },
          ],
        },
        isLoading: false,
        error: null,
        clearQuery: vi.fn(),
        suggestions: [],
        history: [],
        refetch: vi.fn(),
        clearHistory: vi.fn(),
        filters: initialFilters,
        options,
      }),
    );

    renderPage("/ba/salvador/pituba/busca?q=pizza");

    expect(
      screen.getByText(/Resultados parciais para/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum resultado/)).not.toBeInTheDocument();
    expect(screen.getByText(/pode haver mais resultados/)).toBeInTheDocument();
  });
});
