import type { Business } from "@/core/business/types/Business";
import type { Professional } from "@/core/professional/types";
import type { WorkOpportunityCard } from "@/core/work-opportunities";
import {
  getCommunitySearchCandidateLimit,
  SEARCH_RESULT_LIMITS,
} from "@/core/search/config/searchConfig";
import type {
  CommunityLinkedEntityIds,
  SearchBucket,
  SearchBucketTruncation,
  SearchFilters,
  SearchLinkedEntityType,
  SearchProvider,
  SearchProviderInput,
  SearchProviderResult,
  SearchResults,
  WorkOpportunitySearchResult,
} from "@/core/search/contracts";
import {
  businessToSearchDocument,
  classifiedToSearchDocument,
  communityToSearchDocument,
  eventToSearchDocument,
  opportunityToSearchDocument,
  postToSearchDocument,
  professionalToSearchDocument,
} from "@/core/search/services/SearchDocumentMapper";
import { AGENDA_PUBLIC_PATH } from "@/shared/config/moduleSlugs";

const SEARCH_LIMIT = SEARCH_RESULT_LIMITS.DEFAULT;

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error
    ? signal.reason
    : new DOMException("Search aborted", "AbortError");
}

function domainLimit(filters: SearchFilters): number {
  return filters.communityId ? getCommunitySearchCandidateLimit() : SEARCH_LIMIT;
}

function getLinkedIdsForEntityType(
  linkedIds: CommunityLinkedEntityIds,
  entityType: SearchLinkedEntityType,
): ReadonlySet<string> | undefined {
  switch (entityType) {
    case "business":
      return linkedIds.business;
    case "professional":
      return linkedIds.professional;
    case "classified":
      return linkedIds.classified;
    case "event":
      return linkedIds.event;
    case "post":
      return linkedIds.post;
  }
}

/** Sem corte: devolve todos; o corte honesto é de `sliceBucket`. */
function filterByLinkedEntityIds<T>(
  items: readonly T[],
  linkedIds: CommunityLinkedEntityIds,
  entityType: SearchLinkedEntityType,
  getEntityId: (item: T) => string | null | undefined,
  requireLinkedEntity: boolean,
): T[] {
  const ids = getLinkedIdsForEntityType(linkedIds, entityType);
  if (!ids?.size) return requireLinkedEntity ? [] : [...items];

  return items.filter((item) => {
    const entityId = getEntityId(item);
    return Boolean(entityId && ids.has(entityId));
  });
}

/**
 * Corte do bucket sem inventar total (onda 285B):
 * - itens pós-filtro além do limite => truncamento provado;
 * - pool de candidatos no teto do domínio (`candidateCapHit`) sem item
 *   extra visível => truncamento possível, salvo `capHitCertainty`
 *   provada por sinal do domínio (ex.: `hasMore` de eventos).
 */
function sliceBucket<T>(
  bucket: SearchBucket,
  items: readonly T[],
  options: {
    limit?: number;
    candidateCapHit?: boolean;
    capHitCertainty?: SearchBucketTruncation["certainty"];
  } = {},
): { items: T[]; truncation?: SearchBucketTruncation } {
  const limit = options.limit ?? SEARCH_LIMIT;
  if (items.length > limit) {
    return {
      items: items.slice(0, limit),
      truncation: { bucket, limit, certainty: "proven" },
    };
  }
  if (options.candidateCapHit) {
    return {
      items: [...items],
      truncation: {
        bucket,
        limit,
        certainty: options.capHitCertainty ?? "possible",
      },
    };
  }
  return { items: [...items] };
}

function result<K extends SearchBucket>(
  bucket: K,
  items: SearchResults[K],
  documents: SearchProviderResult["documents"],
  truncation?: SearchBucketTruncation,
): SearchProviderResult {
  return {
    bucket,
    documents,
    payload: { [bucket]: items } as Pick<SearchResults, K>,
    ...(truncation ? { truncation } : {}),
  };
}

function toOpportunity(card: WorkOpportunityCard): WorkOpportunitySearchResult {
  return {
    id: card.id,
    headline: card.headline,
    professional_category: card.professional_category,
    opportunity_type: card.opportunity_type,
    territory_name: card.territory_name,
    urgency: card.urgency,
    availability_notes: card.availability_notes,
    professional_id: card.professional_id,
    professional_name: card.professional_name,
    post_id: card.post_id,
    source_kind: "work_opportunity",
    target_url: `/oportunidades/${card.id}`,
    published_at: card.published_at,
    created_at: card.created_at,
  };
}

const COMMUNITIES_SEARCH_LIMIT = 12;

function territoryLocationIds(
  filters: SearchFilters,
): ReadonlySet<string> | null {
  const territoryFilter = filters.territoryFilter;
  if (!territoryFilter || territoryFilter.scope === "none") return null;
  return new Set(
    territoryFilter.scope === "location"
      ? [territoryFilter.location_id]
      : territoryFilter.location_ids,
  );
}

const communitiesProvider: SearchProvider = {
  bucket: "communities",
  linkedEntityTypes: [],
  async search({ query, filters, signal }) {
    throwIfAborted(signal);
    const { CommunityExperienceService } = await import(
      "@/core/community-experience/services/CommunityExperienceService"
    );
    throwIfAborted(signal);
    const locationIds = territoryLocationIds(filters);
    // Com escopo (território/comunidade), filtra depois de um pool maior:
    // cortar em 12 antes do filtro escondia o match e ignorava o território.
    const scoped = Boolean(filters.communityId) || locationIds !== null;
    const limit = SEARCH_RESULT_LIMITS.COMMUNITIES;
    // Sentinela limite+1 fora de escopo; com escopo, pool maior e o
    // extra fora do escopo só prova corte possível do alvo (285B).
    const found = await CommunityExperienceService.searchPublicCommunities(
      query,
      scoped ? getCommunitySearchCandidateLimit() : limit + 1,
    );
    throwIfAborted(signal);
    const scopedCommunities = found
      .filter(
        (community) =>
          !filters.communityId || community.id === filters.communityId,
      )
      .filter(
        (community) =>
          locationIds === null ||
          locationIds.has(community.territory_id) ||
          (community.city_id !== null && locationIds.has(community.city_id)),
      );
    const { items: communities, truncation } = sliceBucket(
      "communities",
      scopedCommunities,
      { limit, candidateCapHit: scoped && found.length >= getCommunitySearchCandidateLimit() },
    );
    return result(
      "communities",
      communities,
      communities.map(communityToSearchDocument),
      truncation,
    );
  },
};

const businessesProvider: SearchProvider = {
  bucket: "businesses",
  linkedEntityTypes: ["business"],
  async search({ query, filters, linkedEntityIds, signal }) {
    throwIfAborted(signal);
    const { BusinessService } = await import("@/core/business");
    throwIfAborted(signal);
    const candidateLimit = domainLimit(filters);
    const page = await BusinessService.getBusinessesList({
      searchQuery: query,
      // Sentinela +1 fora de comunidade; no pool de comunidade o teto do
      // domínio é 100 (pageSize maior é inválido e voltaria vazio).
      pageSize: filters.communityId ? candidateLimit : candidateLimit + 1,
      pageParam: 0,
      filter: filters.territoryFilter,
    });
    throwIfAborted(signal);
    const raw = page.businesses as Business[];
    const filtered = filterByLinkedEntityIds(
      raw,
      linkedEntityIds,
      "business",
      (business) => business.id,
      Boolean(filters.communityId),
    );
    const { items: businesses, truncation } = sliceBucket(
      "businesses",
      filtered,
      {
        candidateCapHit: filters.communityId
          ? raw.length >= candidateLimit &&
            Boolean(linkedEntityIds.business?.size)
          : raw.length > candidateLimit,
      },
    );
    return result(
      "businesses",
      businesses,
      businesses.map(businessToSearchDocument),
      truncation,
    );
  },
};

const professionalsProvider: SearchProvider = {
  bucket: "professionals",
  linkedEntityTypes: ["professional"],
  async search({ query, filters, linkedEntityIds, signal }) {
    throwIfAborted(signal);
    const [{ ProfessionalService }, { ProfessionalUrlService }] =
      await Promise.all([
        import("@/core/professional/services/ProfessionalService"),
        import("@/core/professional/services/ProfessionalUrlService"),
      ]);
    throwIfAborted(signal);
    const found = await ProfessionalService.searchProfessionals(query, {
      min_rating: filters.minRating,
      territoryFilter: filters.territoryFilter,
      // Pool de comunidade maior que o corte (296B): sem limit o
      // default 20 cortava antes do filtro de vínculos.
      limit: domainLimit(filters),
    });
    throwIfAborted(signal);
    const mapped = (found as Professional[]).flatMap((professional) => {
      const targetUrl = ProfessionalUrlService.getCanonicalUrlFromTarget(professional);
      return targetUrl
        ? [{ ...professional, target_url: targetUrl }]
        : [];
    });
    const filtered = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "professional",
      (professional) => professional.professional_data_id,
      Boolean(filters.communityId),
    );
    const { items: professionals, truncation } = sliceBucket(
      "professionals",
      filtered,
      {
        // searchProfessionals não aceita limite (teto interno de 20):
        // pool cheio é corte possível, nunca provado aqui.
        candidateCapHit:
          (found as Professional[]).length >= SEARCH_LIMIT &&
          (!filters.communityId ||
            Boolean(linkedEntityIds.professional?.size)),
      },
    );
    return result(
      "professionals",
      professionals,
      professionals.map(professionalToSearchDocument),
      truncation,
    );
  },
};

const opportunitiesProvider: SearchProvider = {
  bucket: "opportunities",
  linkedEntityTypes: [],
  async search({ query, filters, signal }) {
    throwIfAborted(signal);
    if (filters.communityId && !filters.territoryFilter) {
      return result("opportunities", [], []);
    }
    const territoryFilter = filters.territoryFilter;
    // Escopo group vazio não pode cair no serviço sem filtro (o serviço
    // ignora territoryLocationIds vazio): falha fechado, sem afirmar escopo.
    if (
      territoryFilter?.scope === "group" &&
      territoryFilter.location_ids.length === 0
    ) {
      return result("opportunities", [], []);
    }
    const { WorkOpportunitiesService } = await import(
      "@/core/work-opportunities"
    );
    throwIfAborted(signal);
    const cards = await WorkOpportunitiesService.listPublicOpportunityCards({
      search: query,
      // group = cidade + descendentes (BuscaPage includeDescendants):
      // sem territoryLocationIds o bucket voltava sem escopo territorial.
      ...(territoryFilter?.scope === "location"
        ? { territoryLocationId: territoryFilter.location_id }
        : territoryFilter?.scope === "group"
          ? { territoryLocationIds: [...territoryFilter.location_ids] }
          : {}),
      limit: SEARCH_LIMIT + 1,
    });
    throwIfAborted(signal);
    const { items: opportunities, truncation } = sliceBucket(
      "opportunities",
      cards.map(toOpportunity),
    );
    return result(
      "opportunities",
      opportunities,
      opportunities.map(opportunityToSearchDocument),
      truncation,
    );
  },
};

const classifiedsProvider: SearchProvider = {
  bucket: "classifieds",
  linkedEntityTypes: ["classified"],
  async search({ query, filters, linkedEntityIds, signal }) {
    throwIfAborted(signal);
    const { ClassifiedUrlService, searchClassifieds } = await import(
      "@/core/classifieds/services"
    );
    throwIfAborted(signal);
    const candidateLimit = domainLimit(filters);
    const found = await searchClassifieds(query, {
      filter: filters.territoryFilter,
      // Sentinela +1 fora de comunidade; pool de comunidade já está no
      // teto de 100 do domínio (acima disso o domínio clampa).
      limit: filters.communityId ? candidateLimit : candidateLimit + 1,
    });
    throwIfAborted(signal);
    const mapped = found.map((classified) => ({
      ...classified,
      target_url: ClassifiedUrlService.buildPublicUrl(classified),
    }));
    const filtered = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "classified",
      (classified) => classified.id,
      Boolean(filters.communityId),
    );
    const { items: classifieds, truncation } = sliceBucket(
      "classifieds",
      filtered,
      {
        candidateCapHit: filters.communityId
          ? found.length >= candidateLimit &&
            Boolean(linkedEntityIds.classified?.size)
          : found.length > candidateLimit,
      },
    );
    return result(
      "classifieds",
      classifieds,
      classifieds.map(classifiedToSearchDocument),
      truncation,
    );
  },
};

const eventsProvider: SearchProvider = {
  bucket: "events",
  linkedEntityTypes: ["event"],
  async search({ query, filters, linkedEntityIds, signal }) {
    throwIfAborted(signal);
    const { eventsReadService } = await import("@/core/community-events");
    throwIfAborted(signal);
    const page = await eventsReadService.getEventsPage({
      search: query,
      territoryFilter: filters.territoryFilter,
      statuses: ["upcoming", "ongoing"],
      pageSize: domainLimit(filters),
      sortBy: "date",
      sortOrder: "asc",
    });
    throwIfAborted(signal);
    const mapped = page.items.map((event) => ({
      ...event,
      // Sem rota de detalhe montada: resultado de evento abre a agenda viva.
      target_url: AGENDA_PUBLIC_PATH,
    }));
    const filtered = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "event",
      (event) => event.id,
      Boolean(filters.communityId),
    );
    const { items: events, truncation } = sliceBucket("events", filtered, {
      // hasMore é sinal real do domínio: fora de comunidade prova o corte;
      // no pool de comunidade, itens além do pool podem ou não ser vinculados.
      candidateCapHit:
        page.hasMore &&
        (!filters.communityId || Boolean(linkedEntityIds.event?.size)),
      capHitCertainty: filters.communityId ? "possible" : "proven",
    });
    return result(
      "events",
      events,
      events.map(eventToSearchDocument),
      truncation,
    );
  },
};

const postsProvider: SearchProvider = {
  bucket: "posts",
  linkedEntityTypes: ["post"],
  async search({ query, filters, linkedEntityIds, signal }) {
    throwIfAborted(signal);
    const { searchPublicPosts } = await import("@/core/posts/services");
    throwIfAborted(signal);
    const candidateLimit = domainLimit(filters);
    const found = await searchPublicPosts(query, {
      territoryFilter: filters.territoryFilter,
      limit: candidateLimit + 1,
    });
    throwIfAborted(signal);
    const mapped = found.map((post) => ({ ...post, target_url: null }));
    const filtered = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "post",
      (post) => post.id,
      Boolean(filters.communityId),
    );
    const { items: posts, truncation } = sliceBucket("posts", filtered, {
      candidateCapHit:
        found.length > candidateLimit &&
        (!filters.communityId || Boolean(linkedEntityIds.post?.size)),
    });
    return result(
      "posts",
      posts,
      posts.map(postToSearchDocument),
      truncation,
    );
  },
};

const SEARCH_PROVIDERS: readonly SearchProvider[] = [
  communitiesProvider,
  businessesProvider,
  professionalsProvider,
  opportunitiesProvider,
  classifiedsProvider,
  eventsProvider,
  postsProvider,
];

export const SEARCH_PROVIDER_BUCKET_ORDER = SEARCH_PROVIDERS.map(
  (provider) => provider.bucket,
) as readonly SearchBucket[];

export function hasSearchProvider(bucket: SearchBucket): boolean {
  return SEARCH_PROVIDERS.some((provider) => provider.bucket === bucket);
}

export function getSearchProviders(
  providerBuckets: readonly SearchBucket[],
  category: SearchFilters["category"] = "all",
) {
  const authorizedBuckets = new Set(providerBuckets);
  return SEARCH_PROVIDERS.filter(
    (provider) =>
      authorizedBuckets.has(provider.bucket) &&
      (category === "all" || category === provider.bucket),
  );
}

export function getLinkedEntityTypes(
  providers: readonly SearchProvider[],
): SearchLinkedEntityType[] {
  return Array.from(
    new Set(providers.flatMap((provider) => provider.linkedEntityTypes)),
  );
}

export function createProviderInput(
  query: string,
  filters: SearchFilters,
  linkedEntityIds: CommunityLinkedEntityIds,
  signal?: AbortSignal,
): SearchProviderInput {
  return { query, filters, linkedEntityIds, signal };
}
