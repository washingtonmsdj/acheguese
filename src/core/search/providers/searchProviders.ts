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

function filterByLinkedEntityIds<T>(
  items: readonly T[],
  linkedIds: CommunityLinkedEntityIds,
  entityType: SearchLinkedEntityType,
  getEntityId: (item: T) => string | null | undefined,
  requireLinkedEntity: boolean,
): T[] {
  const ids = getLinkedIdsForEntityType(linkedIds, entityType);
  if (!ids?.size) return requireLinkedEntity ? [] : [...items].slice(0, SEARCH_LIMIT);

  return items
    .filter((item) => {
      const entityId = getEntityId(item);
      return Boolean(entityId && ids.has(entityId));
    })
    .slice(0, SEARCH_LIMIT);
}

function result<K extends SearchBucket>(
  bucket: K,
  items: SearchResults[K],
  documents: SearchProviderResult["documents"],
): SearchProviderResult {
  return {
    bucket,
    documents,
    payload: { [bucket]: items } as Pick<SearchResults, K>,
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

const communitiesProvider: SearchProvider = {
  bucket: "communities",
  linkedEntityTypes: [],
  async search({ query, filters, signal }) {
    throwIfAborted(signal);
    const { CommunityExperienceService } = await import(
      "@/core/community-experience/services/CommunityExperienceService"
    );
    throwIfAborted(signal);
    const found = await CommunityExperienceService.searchPublicCommunities(query, 12);
    throwIfAborted(signal);
    const communities = filters.communityId
      ? found.filter((community) => community.id === filters.communityId)
      : found;
    return result(
      "communities",
      communities,
      communities.map(communityToSearchDocument),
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
    const page = await BusinessService.getBusinessesList({
      searchQuery: query,
      pageSize: domainLimit(filters),
      pageParam: 0,
      filter: filters.territoryFilter,
    });
    throwIfAborted(signal);
    const businesses = filterByLinkedEntityIds(
      page.businesses as Business[],
      linkedEntityIds,
      "business",
      (business) => business.id,
      Boolean(filters.communityId),
    );
    return result("businesses", businesses, businesses.map(businessToSearchDocument));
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
      city: filters.city,
      neighborhood: filters.neighborhood,
      min_rating: filters.minRating,
      territoryFilter: filters.territoryFilter,
    });
    throwIfAborted(signal);
    const mapped = (found as Professional[]).flatMap((professional) => {
      const targetUrl = ProfessionalUrlService.getCanonicalUrlFromTarget(professional);
      return targetUrl
        ? [{ ...professional, target_url: targetUrl }]
        : [];
    });
    const professionals = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "professional",
      (professional) => professional.professional_data_id,
      Boolean(filters.communityId),
    );
    return result(
      "professionals",
      professionals,
      professionals.map(professionalToSearchDocument),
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
    const { WorkOpportunitiesService } = await import(
      "@/core/work-opportunities"
    );
    throwIfAborted(signal);
    const cards = await WorkOpportunitiesService.listPublicOpportunityCards({
      search: query,
      territoryLocationId:
        filters.territoryFilter?.scope === "location"
          ? filters.territoryFilter.location_id
          : undefined,
      limit: SEARCH_LIMIT,
    });
    throwIfAborted(signal);
    const opportunities = cards.map(toOpportunity);
    return result(
      "opportunities",
      opportunities,
      opportunities.map(opportunityToSearchDocument),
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
    const found = await searchClassifieds(query, {
      filter: filters.territoryFilter,
      limit: domainLimit(filters),
    });
    throwIfAborted(signal);
    const mapped = found.map((classified) => ({
      ...classified,
      target_url: ClassifiedUrlService.buildPublicUrl(classified),
    }));
    const classifieds = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "classified",
      (classified) => classified.id,
      Boolean(filters.communityId),
    );
    return result(
      "classifieds",
      classifieds,
      classifieds.map(classifiedToSearchDocument),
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
    const events = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "event",
      (event) => event.id,
      Boolean(filters.communityId),
    );
    return result("events", events, events.map(eventToSearchDocument));
  },
};

const postsProvider: SearchProvider = {
  bucket: "posts",
  linkedEntityTypes: ["post"],
  async search({ query, filters, linkedEntityIds, signal }) {
    throwIfAborted(signal);
    const { searchPublicPosts } = await import("@/core/posts/services");
    throwIfAborted(signal);
    const found = await searchPublicPosts(query, {
      territoryFilter: filters.territoryFilter,
      limit: domainLimit(filters),
    });
    throwIfAborted(signal);
    const mapped = found.map((post) => ({ ...post, target_url: null }));
    const posts = filterByLinkedEntityIds(
      mapped,
      linkedEntityIds,
      "post",
      (post) => post.id,
      Boolean(filters.communityId),
    );
    return result("posts", posts, posts.map(postToSearchDocument));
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
