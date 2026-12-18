import { beforeEach, describe, expect, it, vi } from "vitest";

import { SearchService } from "../SearchService";

const mocks = vi.hoisted(() => ({
  searchPublicCommunities: vi.fn(),
  listActiveByCommunity: vi.fn(),
  getBusinessesList: vi.fn(),
  getBusinessCanonicalUrl: vi.fn(),
  searchProfessionals: vi.fn(),
  getProfessionalCanonicalUrl: vi.fn(),
  listPublicOpportunityCards: vi.fn(),
  searchClassifieds: vi.fn(),
  buildClassifiedPublicUrl: vi.fn(),
  getEventsPage: vi.fn(),
  searchPublicPosts: vi.fn(),
  trackError: vi.fn(),
  trackPerformance: vi.fn(),
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/core/business", () => ({
  BusinessService: {
    getBusinessesList: mocks.getBusinessesList,
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: {
    getCanonicalUrl: mocks.getBusinessCanonicalUrl,
  },
}));

vi.mock("@/core/community-experience/services/CommunityExperienceService", () => ({
  CommunityExperienceService: {
    searchPublicCommunities: mocks.searchPublicCommunities,
  },
}));

vi.mock("@/core/community-experience/services/CommunityEntityLinkService", () => ({
  CommunityEntityLinkService: {
    listActiveByCommunity: mocks.listActiveByCommunity,
  },
}));

vi.mock("@/core/classifieds/services", () => ({
  ClassifiedUrlService: {
    buildPublicUrl: mocks.buildClassifiedPublicUrl,
  },
  searchClassifieds: mocks.searchClassifieds,
}));

vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    searchProfessionals: mocks.searchProfessionals,
  },
}));

vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {
    getCanonicalUrlFromTarget: mocks.getProfessionalCanonicalUrl,
  },
}));

vi.mock("@/core/posts/services", () => ({
  searchPublicPosts: mocks.searchPublicPosts,
}));

vi.mock("@/core/community-events", () => ({
  eventsReadService: {
    getEventsPage: mocks.getEventsPage,
  },
}));

vi.mock("@/core/work-opportunities", () => ({
  WorkOpportunitiesService: {
    listPublicOpportunityCards: mocks.listPublicOpportunityCards,
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
  trackPerformance: mocks.trackPerformance,
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: mocks.logger,
}));

const ALL_PROVIDER_BUCKETS = [
  "communities",
  "businesses",
  "professionals",
  "opportunities",
  "classifieds",
  "events",
  "posts",
] as const;

const BUSINESS_ONLY_BUCKETS = ["businesses"] as const;

const territoryFilter = {
  scope: "location" as const,
  location_id: "loc-pituba",
};

const community = {
  id: "community-1",
  name: "Pituba",
  slug: "pituba",
  city_id: "city-salvador",
  territory_type: "neighborhood",
  territory_id: "loc-pituba",
  status: "active",
  headline: "Comunidade da Pituba",
  description: null,
  is_featured: true,
  sort_order: 1,
};

const business = {
  id: "business-1",
  profile_id: "profile-business-1",
  name: "Pizzaria Central",
  category: "restaurant",
  description: "Pizza no bairro",
  logo_url: "https://cdn.example.com/business.png",
  slug: "pizzaria-central",
  geographic_path: "/br/ba/salvador/pituba",
  location: { name: "Pituba" },
  business_city: "Salvador",
  business_state: "BA",
  rating: 4.8,
  total_reviews: 12,
  is_premium: false,
  is_verified: true,
  created_at: "2026-07-01T00:00:00Z",
};

const unlinkedBusiness = {
  ...business,
  id: "business-unlinked",
  profile_id: "profile-business-unlinked",
  name: "Pizzaria Fora da Comunidade",
};

const professional = {
  professional_data_id: "professional-data-1",
  id: "professional-1",
  profile_id: "profile-professional-1",
  name: "Maria Oliveira",
  category: "beleza",
  description: "Atendimento em domicilio",
  logo_url: "https://cdn.example.com/professional.png",
  neighborhood: "Pituba",
  city: "Salvador",
  rating: 4.9,
  total_reviews: 8,
  is_verified: true,
  is_accepting_clients: true,
  created_at: "2026-07-01T00:00:00Z",
};

const unlinkedProfessional = {
  ...professional,
  professional_data_id: "professional-data-unlinked",
  id: "professional-unlinked",
  name: "Servico Fora da Comunidade",
};

const opportunity = {
  id: "opportunity-1",
  author_profile_id: "profile-1",
  author_name: "Joao",
  author_avatar_url: null,
  professional_id: "professional-data-1",
  opportunity_type: "quick_job",
  headline: "Preciso de pizzaiolo",
  description: "Turno noturno",
  professional_category: "gastronomia",
  territory_location_id: "loc-pituba",
  territory_name: "Pituba",
  urgency: "24h",
  availability_notes: "Hoje a noite",
  compensation_notes: null,
  contact_notes: null,
  visibility: "public_listed",
  status: "active",
  post_id: "post-opportunity-1",
  created_at: "2026-07-01T00:00:00Z",
  published_at: "2026-07-01T00:00:00Z",
  professional_slug: "maria-oliveira",
  professional_name: "Maria Oliveira",
  service_category: "gastronomia",
};

const classified = {
  id: "classified-1",
  title: "Forno usado",
  description: "Forno para pizza",
  price: 900,
  category: "equipamentos",
  condition: "good",
  photos: ["https://cdn.example.com/classified.png"],
  seller_id: "seller-1",
  public_id: "abc12345",
  location_id: "loc-pituba",
  territory: {
    id: "loc-pituba",
    name: "Pituba",
    slug: "pituba",
    type: "neighborhood",
    parent_id: "city-salvador",
    geographic_path: "/br/ba/salvador/pituba",
  },
  status: "active",
  is_active: true,
  is_featured: false,
  latitude: null,
  longitude: null,
  created_at: "2026-07-01T00:00:00Z",
  updated_at: "2026-07-01T00:00:00Z",
};

const unlinkedClassified = {
  ...classified,
  id: "classified-unlinked",
  title: "Forno fora da comunidade",
};

const event = {
  id: "event-1",
  title: "Festival de Pizza",
  description: "Evento gastronomico local",
  date: "2026-07-10T20:00:00Z",
  location: "Praca da Pituba",
  organizer_profile_id: "profile-event-1",
  category: "gastronomia",
  image_url: "https://cdn.example.com/event.png",
  neighborhood: "Pituba",
  city: "Salvador",
  is_free: true,
  current_participants: 40,
  status: "upcoming",
  published_at: "2026-07-01T00:00:00Z",
  created_at: "2026-07-01T00:00:00Z",
  updated_at: "2026-07-01T00:00:00Z",
};

const unlinkedEvent = {
  ...event,
  id: "event-unlinked",
  title: "Evento fora da comunidade",
};

const post = {
  id: "post-1",
  author_profile_id: "profile-post-1",
  type: "recomendacao",
  content: "Alguem recomenda pizzaria na Pituba?",
  image_url: null,
  location_id: "loc-pituba",
  location: { id: "loc-pituba", name: "Pituba" },
  reach: "neighborhood",
  likes_count: 3,
  comments_count: 2,
  created_at: "2026-07-01T00:00:00Z",
  updated_at: "2026-07-01T00:00:00Z",
};

const unlinkedPost = {
  ...post,
  id: "post-unlinked",
  content: "Post fora da comunidade",
};

describe("SearchService", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.listActiveByCommunity.mockResolvedValue([]);
    mocks.searchPublicCommunities.mockResolvedValue([community]);
    mocks.getBusinessesList.mockResolvedValue({ businesses: [business] });
    mocks.getBusinessCanonicalUrl.mockReturnValue(
      "/ba/salvador/pituba/empresas/pizzaria-central",
    );
    mocks.searchProfessionals.mockResolvedValue([professional]);
    mocks.getProfessionalCanonicalUrl.mockReturnValue("/profissionais/maria-oliveira");
    mocks.listPublicOpportunityCards.mockResolvedValue([opportunity]);
    mocks.searchClassifieds.mockResolvedValue([classified]);
    mocks.buildClassifiedPublicUrl.mockReturnValue("/c/abc12345");
    mocks.getEventsPage.mockResolvedValue({
      items: [event],
      totalCount: 1,
      hasMore: false,
      nextPage: null,
    });
    mocks.searchPublicPosts.mockResolvedValue([post]);
  });

  it("returns empty results and does not hit domain services for short queries", async () => {
    const result = await SearchService.search("p");

    expect(result).toMatchObject({
      documents: [],
      communities: [],
      businesses: [],
      professionals: [],
      opportunities: [],
      classifieds: [],
      events: [],
      posts: [],
      total: 0,
    });
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
    expect(mocks.searchPublicCommunities).not.toHaveBeenCalled();
    expect(mocks.listActiveByCommunity).not.toHaveBeenCalled();
  });

  it("fails closed when the caller does not authorize provider buckets", async () => {
    const result = await SearchService.search("pizza", {
      category: "all",
      territoryFilter,
    });

    expect(result.total).toBe(0);
    expect(result.documents).toEqual([]);
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
    expect(mocks.searchProfessionals).not.toHaveBeenCalled();
    expect(mocks.getEventsPage).not.toHaveBeenCalled();
  });

  it("federates canonical domain read models into SearchDocument results", async () => {
    const result = await SearchService.search(
      "pizza",
      {
        category: "all",
        territoryFilter,
      },
      { providerBuckets: ALL_PROVIDER_BUCKETS },
    );

    expect(result.total).toBe(7);
    expect(result.documents.map((document) => document.type)).toEqual([
      "community",
      "business",
      "professional",
      "opportunity",
      "classified",
      "event",
      "post",
    ]);
    expect(result.documents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "community-1",
          type: "community",
          title: "Pituba",
          url: null,
        }),
        expect.objectContaining({
          id: "business-1",
          type: "business",
          title: "Pizzaria Central",
          url: "/ba/salvador/pituba/empresas/pizzaria-central",
          territoryLabel: "Pituba",
        }),
        expect.objectContaining({
          id: "classified-1",
          type: "classified",
          title: "Forno usado",
          url: "/c/abc12345",
        }),
        expect.objectContaining({
          id: "event-1",
          type: "event",
          title: "Festival de Pizza",
          url: "/agenda",
        }),
      ]),
    );

    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({
        searchQuery: "pizza",
        filter: territoryFilter,
      }),
    );
    expect(mocks.searchProfessionals).toHaveBeenCalledWith(
      "pizza",
      expect.objectContaining({ territoryFilter }),
    );
    expect(mocks.searchClassifieds).toHaveBeenCalledWith(
      "pizza",
      expect.objectContaining({ filter: territoryFilter }),
    );
    expect(mocks.getEventsPage).toHaveBeenCalledWith(
      expect.objectContaining({ search: "pizza", territoryFilter }),
    );
    expect(mocks.searchPublicPosts).toHaveBeenCalledWith(
      "pizza",
      expect.objectContaining({ territoryFilter }),
    );
  });

  it("only queries the selected category bucket", async () => {
    const result = await SearchService.search(
      "pizza",
      {
        category: "events",
        territoryFilter,
      },
      { providerBuckets: ALL_PROVIDER_BUCKETS },
    );

    expect(result.total).toBe(1);
    expect(result.documents).toEqual([
      expect.objectContaining({ type: "event", id: "event-1" }),
    ]);
    expect(result.events).toHaveLength(1);
    expect(mocks.getEventsPage).toHaveBeenCalledTimes(1);
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
    expect(mocks.searchProfessionals).not.toHaveBeenCalled();
    expect(mocks.searchClassifieds).not.toHaveBeenCalled();
    expect(mocks.searchPublicPosts).not.toHaveBeenCalled();
  });

  it("does not query caller-unauthorized buckets or expose them in suggestions", async () => {
    const providerBuckets = [
      "communities",
      "businesses",
      "professionals",
      "classifieds",
      "posts",
    ] as const;

    const result = await SearchService.search(
      "pizza",
      {
        category: "all",
        territoryFilter,
      },
      { providerBuckets },
    );

    expect(result.documents.map((document) => document.type)).toEqual([
      "community",
      "business",
      "professional",
      "classified",
      "post",
    ]);
    expect(result.opportunities).toHaveLength(0);
    expect(result.events).toHaveLength(0);
    expect(mocks.listPublicOpportunityCards).not.toHaveBeenCalled();
    expect(mocks.getEventsPage).not.toHaveBeenCalled();
    expect(SearchService.getSearchSuggestions(providerBuckets)).not.toContain(
      "eventos hoje",
    );

    const explicitUnauthorizedResult = await SearchService.search(
      "pizza",
      {
        category: "events",
        territoryFilter,
      },
      { providerBuckets },
    );

    expect(explicitUnauthorizedResult.total).toBe(0);
    expect(mocks.getEventsPage).not.toHaveBeenCalled();
  });

  it("exposes suggestions only from caller-authorized search buckets", () => {
    expect(SearchService.getSearchSuggestions(BUSINESS_ONLY_BUCKETS)).toEqual([
      "restaurantes",
      "salao de beleza",
      "pet shop",
      "farmacia",
    ]);
  });

  it("adds provider-specific suggestions only when that provider is authorized", () => {
    const suggestions = SearchService.getSearchSuggestions([
      "businesses",
      "professionals",
    ]);

    expect(suggestions).toEqual([
      "restaurantes",
      "salao de beleza",
      "pet shop",
      "farmacia",
      "pedreiro pituba",
      "pizzaiolo",
      "eletricista amaralina",
      "encanador",
    ]);
    expect(suggestions).not.toContain("comunidade pituba");
    expect(suggestions).not.toContain("bicicleta usada");
    expect(suggestions).not.toContain("eventos hoje");
    expect(suggestions).not.toContain("vagas perto de mim");
  });

  it("fails closed for community-scoped linked buckets without active links", async () => {
    mocks.listActiveByCommunity.mockResolvedValue([]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business, unlinkedBusiness],
    });

    const result = await SearchService.search(
      "pizza",
      {
        category: "businesses",
        territoryFilter,
        communityId: "community-1",
      },
      { providerBuckets: ALL_PROVIDER_BUCKETS },
    );

    expect(mocks.listActiveByCommunity).toHaveBeenCalledWith(
      "community-1",
      expect.objectContaining({
        entityTypes: ["business"],
      }),
    );
    expect(result.total).toBe(0);
    expect(result.businesses).toEqual([]);
    expect(result.documents).toEqual([]);
  });

  it("fails closed for community opportunities without canonical territory", async () => {
    const result = await SearchService.search(
      "pizza",
      {
        category: "opportunities",
        communityId: "community-1",
      },
      { providerBuckets: ALL_PROVIDER_BUCKETS },
    );

    expect(result.total).toBe(0);
    expect(result.opportunities).toEqual([]);
    expect(mocks.listPublicOpportunityCards).not.toHaveBeenCalled();
  });

  it("filters supported domain buckets by active community entity links", async () => {
    const otherCommunity = {
      ...community,
      id: "community-unlinked",
      name: "Outra Comunidade",
      slug: "outra-comunidade",
    };

    mocks.searchPublicCommunities.mockResolvedValue([community, otherCommunity]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [unlinkedBusiness, business],
    });
    mocks.searchProfessionals.mockResolvedValue([unlinkedProfessional, professional]);
    mocks.searchClassifieds.mockResolvedValue([unlinkedClassified, classified]);
    mocks.getEventsPage.mockResolvedValue({
      items: [unlinkedEvent, event],
      totalCount: 2,
      hasMore: false,
      nextPage: null,
    });
    mocks.searchPublicPosts.mockResolvedValue([unlinkedPost, post]);
    mocks.listActiveByCommunity.mockResolvedValue([
      { entity_type: "business", entity_id: "business-1" },
      { entity_type: "professional", entity_id: "professional-data-1" },
      { entity_type: "classified", entity_id: "classified-1" },
      { entity_type: "event", entity_id: "event-1" },
      { entity_type: "post", entity_id: "post-1" },
    ]);

    const result = await SearchService.search(
      "pizza",
      {
        category: "all",
        territoryFilter,
        communityId: "community-1",
      },
      { providerBuckets: ALL_PROVIDER_BUCKETS },
    );

    expect(mocks.listActiveByCommunity).toHaveBeenCalledWith(
      "community-1",
      expect.objectContaining({
        entityTypes: ["business", "professional", "classified", "event", "post"],
      }),
    );
    expect(result.documents.map((document) => `${document.type}:${document.id}`)).toEqual([
      "community:community-1",
      "business:business-1",
      "professional:professional-data-1",
      "opportunity:opportunity-1",
      "classified:classified-1",
      "event:event-1",
      "post:post-1",
    ]);
    expect(result.documents).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "business-unlinked" }),
        expect.objectContaining({ id: "professional-data-unlinked" }),
        expect.objectContaining({ id: "classified-unlinked" }),
        expect.objectContaining({ id: "event-unlinked" }),
        expect.objectContaining({ id: "post-unlinked" }),
        expect.objectContaining({ id: "community-unlinked" }),
      ]),
    );
  });

  it("isolates a failed provider without discarding healthy domain results", async () => {
    mocks.getBusinessesList.mockRejectedValueOnce(new Error("business unavailable"));

    const result = await SearchService.search(
      "pizza",
      {
        category: "all",
        territoryFilter,
      },
      { providerBuckets: ALL_PROVIDER_BUCKETS },
    );

    expect(result.businesses).toEqual([]);
    expect(result.failedBuckets).toEqual(["businesses"]);
    expect(result.total).toBe(6);
    expect(result.documents.map((document) => document.type)).not.toContain(
      "business",
    );
    expect(result.documents.map((document) => document.type)).toContain("post");
  });

  it("rejects instead of returning empty when every provider fails (erro != vazio)", async () => {
    mocks.getBusinessesList.mockRejectedValueOnce(
      new Error("business unavailable"),
    );

    await expect(
      SearchService.search(
        "pizza",
        { category: "all", territoryFilter },
        { providerBuckets: BUSINESS_ONLY_BUCKETS },
      ),
    ).rejects.toThrow("business unavailable");
  });

  it("rejects when community linked-entity lookup fails instead of faking no links", async () => {
    mocks.listActiveByCommunity.mockRejectedValueOnce(
      new Error("links unavailable"),
    );

    await expect(
      SearchService.search(
        "pizza",
        { category: "all", territoryFilter, communityId: "community-1" },
        { providerBuckets: BUSINESS_ONLY_BUCKETS },
      ),
    ).rejects.toThrow("links unavailable");
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("propagates cancellation without converting it into an empty success", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("cancelled", "AbortError"));

    await expect(
      SearchService.search("pizza", {}, {
        signal: controller.signal,
        providerBuckets: ALL_PROVIDER_BUCKETS,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("keeps search history isolated by explicit scope", () => {
    localStorage.clear();

    SearchService.saveSearchHistory("pizza", "global");
    SearchService.saveSearchHistory("assembleia", "community:community-1");

    expect(SearchService.getSearchHistory("global")).toEqual(["pizza"]);
    expect(
      SearchService.getSearchHistory("community:community-1"),
    ).toEqual(["assembleia"]);

    SearchService.clearSearchHistory("community:community-1");
    expect(
      SearchService.getSearchHistory("community:community-1"),
    ).toEqual([]);
    expect(SearchService.getSearchHistory("global")).toEqual(["pizza"]);
  });

  it("dedupes search history ignoring case, accents and extra spaces", () => {
    localStorage.clear();

    SearchService.saveSearchHistory("Pizza", "global");
    SearchService.saveSearchHistory("salão  de   beleza", "global");
    SearchService.saveSearchHistory("  pízza ", "global");
    SearchService.saveSearchHistory("SALAO DE BELEZA", "global");

    expect(SearchService.getSearchHistory("global")).toEqual([
      "SALAO DE BELEZA",
      "pízza",
    ]);
  });

  it("discards stored history without savedAt instead of showing ownerless terms", () => {
    localStorage.clear();
    localStorage.setItem(
      "search_history",
      JSON.stringify(["Pizza", "farmácia"]),
    );

    expect(SearchService.getSearchHistory("global")).toEqual([]);
    expect(localStorage.getItem("search_history")).toBeNull();
  });

  // Onda 285B: truncamento honesto, sem total inventado.
  it("proves truncation with the limit+1 sentinel and shows only the limit", async () => {
    mocks.getBusinessesList.mockResolvedValue({
      businesses: Array.from({ length: 21 }, (_, index) => ({
        ...business,
        id: `business-${index}`,
        profile_id: `profile-${index}`,
      })),
    });

    const result = await SearchService.search(
      "pizza",
      {},
      { providerBuckets: BUSINESS_ONLY_BUCKETS },
    );

    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 21 }),
    );
    expect(result.businesses).toHaveLength(20);
    expect(result.total).toBe(20);
    expect(result.truncatedBuckets).toEqual([
      { bucket: "businesses", limit: 20, certainty: "proven" },
    ]);
  });

  it("does not flag truncation when exactly the limit exists (sentinel proves completeness)", async () => {
    mocks.getBusinessesList.mockResolvedValue({
      businesses: Array.from({ length: 20 }, (_, index) => ({
        ...business,
        id: `business-${index}`,
        profile_id: `profile-${index}`,
      })),
    });

    const result = await SearchService.search(
      "pizza",
      {},
      { providerBuckets: BUSINESS_ONLY_BUCKETS },
    );

    expect(result.businesses).toHaveLength(20);
    expect(result.truncatedBuckets).toEqual([]);
  });

  it("flags possible truncation when the professional pool hits its internal cap", async () => {
    mocks.searchProfessionals.mockResolvedValue(
      Array.from({ length: 20 }, (_, index) => ({
        ...professional,
        id: `professional-${index}`,
        professional_data_id: `professional-data-${index}`,
      })),
    );

    const result = await SearchService.search(
      "beleza",
      {},
      { providerBuckets: ["professionals"] },
    );

    expect(result.professionals).toHaveLength(20);
    expect(result.truncatedBuckets).toEqual([
      { bucket: "professionals", limit: 20, certainty: "possible" },
    ]);
  });

  it("proves event truncation from the domain hasMore signal", async () => {
    mocks.getEventsPage.mockResolvedValue({
      items: Array.from({ length: 20 }, (_, index) => ({
        ...event,
        id: `event-${index}`,
      })),
      totalCount: 57,
      hasMore: true,
      nextPage: 1,
    });

    const result = await SearchService.search(
      "festival",
      {},
      { providerBuckets: ["events"] },
    );

    expect(result.events).toHaveLength(20);
    // total e o mostrado, nunca o totalCount do dominio.
    expect(result.total).toBe(20);
    expect(result.truncatedBuckets).toEqual([
      { bucket: "events", limit: 20, certainty: "proven" },
    ]);
  });

  it("flags possible truncation when the community candidate pool is exhausted", async () => {
    mocks.listActiveByCommunity.mockResolvedValue([
      { entity_type: "business", entity_id: "business-0" },
    ]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: Array.from({ length: 100 }, (_, index) => ({
        ...business,
        id: `business-${index}`,
        profile_id: `profile-${index}`,
      })),
    });

    const result = await SearchService.search(
      "pizza",
      { communityId: "community-1" },
      { providerBuckets: BUSINESS_ONLY_BUCKETS },
    );

    // Pool de comunidade nao usa sentinela: pageSize 101 seria invalido.
    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 100 }),
    );
    expect(result.businesses).toHaveLength(1);
    expect(result.truncatedBuckets).toEqual([
      { bucket: "businesses", limit: 20, certainty: "possible" },
    ]);
  });

  it("proves community truncation at its own limit of 12 via sentinel", async () => {
    mocks.searchPublicCommunities.mockResolvedValue(
      Array.from({ length: 13 }, (_, index) => ({
        ...community,
        id: `community-${index}`,
        slug: `comunidade-${index}`,
      })),
    );

    const result = await SearchService.search(
      "pituba",
      {},
      { providerBuckets: ["communities"] },
    );

    expect(mocks.searchPublicCommunities).toHaveBeenCalledWith("pituba", 13);
    expect(result.communities).toHaveLength(12);
    expect(result.truncatedBuckets).toEqual([
      { bucket: "communities", limit: 12, certainty: "proven" },
    ]);
  });
});
