/** Canonical orchestration for federated public search. */

import { CommunityEntityLinkService } from "@/core/community-experience/services/CommunityEntityLinkService";
import type { CommunityEntityLinkRecord } from "@/core/community-experience/types";
import {
  getCommunitySearchLinkLimit,
} from "@/core/search/config/searchConfig";
import type {
  CommunityLinkedEntityIds,
  SearchBucket,
  SearchCategory,
  SearchFilters,
  SearchHistoryScope,
  SearchLinkedEntityType,
  SearchProvider,
  SearchProviderResult,
  SearchRequestOptions,
  SearchResults,
} from "@/core/search/contracts";
import {
  createProviderInput,
  getLinkedEntityTypes,
  getSearchProviders,
} from "@/core/search/providers/searchProviders";
import {
  clearSearchHistory,
  getSearchHistory,
  saveSearchHistory,
} from "@/core/search/services/searchHistoryStorage";
import { trackError, trackPerformance } from "@/shared/utils/errorTracking";
import { logger } from "@/shared/utils/logger";

export type {
  ClassifiedSearchResult,
  EventSearchResult,
  PostSearchResult,
  ProfessionalSearchResult,
  SearchBucket,
  SearchBucketTruncation,
  SearchCategory,
  SearchDocument,
  SearchDocumentType,
  SearchFilters,
  SearchHistoryScope,
  SearchRequestOptions,
  SearchResults,
  WorkOpportunitySearchResult,
} from "@/core/search/contracts";

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error
    ? signal.reason
    : new DOMException("Search aborted", "AbortError");
}

/** Chave de dedupe do histórico: caixa, acento e espaço não duplicam termo. */
function historyDedupeKey(term: string): string {
  return term
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const SEARCH_SUGGESTIONS_BY_BUCKET = {
  communities: ["comunidade pituba"],
  businesses: ["restaurantes", "salao de beleza", "pet shop", "farmacia"],
  professionals: [
    "pedreiro pituba",
    "pizzaiolo",
    "eletricista amaralina",
    "encanador",
  ],
  opportunities: ["vagas perto de mim"],
  classifieds: ["bicicleta usada"],
  events: ["eventos hoje"],
  posts: ["recomendacoes do bairro"],
} as const satisfies Record<SearchBucket, readonly string[]>;

const SEARCH_SUGGESTION_BUCKET_ORDER = [
  "businesses",
  "communities",
  "professionals",
  "classifieds",
  "events",
  "opportunities",
  "posts",
] as const satisfies readonly SearchBucket[];

function getSearchSuggestionsForBucket(bucket: SearchBucket): readonly string[] {
  switch (bucket) {
    case "communities":
      return SEARCH_SUGGESTIONS_BY_BUCKET.communities;
    case "businesses":
      return SEARCH_SUGGESTIONS_BY_BUCKET.businesses;
    case "professionals":
      return SEARCH_SUGGESTIONS_BY_BUCKET.professionals;
    case "opportunities":
      return SEARCH_SUGGESTIONS_BY_BUCKET.opportunities;
    case "classifieds":
      return SEARCH_SUGGESTIONS_BY_BUCKET.classifieds;
    case "events":
      return SEARCH_SUGGESTIONS_BY_BUCKET.events;
    case "posts":
      return SEARCH_SUGGESTIONS_BY_BUCKET.posts;
  }
}

function isAllowedLinkedEntityType(
  value: string,
  allowedTypes: readonly SearchLinkedEntityType[],
): value is SearchLinkedEntityType {
  return allowedTypes.some((type) => type === value);
}

function appendLinkedEntityId(
  grouped: Partial<Record<SearchLinkedEntityType, Set<string>>>,
  type: SearchLinkedEntityType,
  entityId: string,
): void {
  switch (type) {
    case "business": {
      const ids = grouped.business ?? new Set<string>();
      ids.add(entityId);
      grouped.business = ids;
      return;
    }
    case "professional": {
      const ids = grouped.professional ?? new Set<string>();
      ids.add(entityId);
      grouped.professional = ids;
      return;
    }
    case "classified": {
      const ids = grouped.classified ?? new Set<string>();
      ids.add(entityId);
      grouped.classified = ids;
      return;
    }
    case "event": {
      const ids = grouped.event ?? new Set<string>();
      ids.add(entityId);
      grouped.event = ids;
      return;
    }
    case "post": {
      const ids = grouped.post ?? new Set<string>();
      ids.add(entityId);
      grouped.post = ids;
      return;
    }
  }
}

export class SearchService {
  private static readonly SLOW_SEARCH_THRESHOLD_MS = 450;

  private static nowMs(): number {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }
    return Date.now();
  }

  private static logSlowSearch(
    scope: string,
    startedAt: number,
    metadata?: Record<string, unknown>,
  ): void {
    const elapsed = this.nowMs() - startedAt;
    if (elapsed < this.SLOW_SEARCH_THRESHOLD_MS) return;
    logger.warn(`[SearchService] Slow ${scope}: ${Math.round(elapsed)}ms`, metadata);
  }

  static async search(
    query: string,
    filters: SearchFilters = {},
    options: SearchRequestOptions = {},
  ): Promise<SearchResults> {
    const startedAt = this.nowMs();
    try {
      const searchTerm = query?.trim() ?? "";
      if (searchTerm.length < 2) return this.emptyResults();
      throwIfAborted(options.signal);

      const category: SearchCategory = filters.category ?? "all";
      const providers = getSearchProviders(
        options.providerBuckets ?? [],
        category,
      );
      const linkedEntityIds = await this.getCommunityLinkedEntityIds(
        filters.communityId,
        providers,
      );
      throwIfAborted(options.signal);

      const outcomes = await Promise.all(
        providers.map((provider) =>
          this.runProvider(
            provider,
            createProviderInput(
              searchTerm,
              filters,
              linkedEntityIds,
              options.signal,
            ),
          ),
        ),
      );
      throwIfAborted(options.signal);

      // Erro != vazio: se nenhum provider respondeu, a busca falhou —
      // rejeitar para a UI mostrar erro+retry, nunca "nenhum resultado".
      const firstFailure = outcomes.find((outcome) => outcome.error);
      if (
        providers.length > 0 &&
        outcomes.every((outcome) => outcome.error)
      ) {
        throw firstFailure?.error;
      }

      return this.mergeProviderResults(outcomes);
    } catch (error) {
      if (isAbortError(error)) throw error;
      trackError(error as Error, {
        component: "SearchService",
        action: "search",
        metadata: {
          queryLength: query?.trim()?.length ?? 0,
          category: filters.category ?? "all",
          hasCommunityScope: Boolean(filters.communityId),
        },
      });
      throw error;
    } finally {
      const durationMs = this.nowMs() - startedAt;
      trackPerformance("search.federated.duration", durationMs, {
        category: filters.category ?? "all",
        hasCommunityScope: Boolean(filters.communityId),
      });
      this.logSlowSearch("federated-search", startedAt, {
        queryLength: query?.trim()?.length ?? 0,
        category: filters.category ?? "all",
        hasCommunityScope: Boolean(filters.communityId),
      });
    }
  }

  private static async runProvider(
    provider: SearchProvider,
    input: Parameters<SearchProvider["search"]>[0],
  ): Promise<{ result: SearchProviderResult; error?: unknown }> {
    try {
      return { result: await provider.search(input) };
    } catch (error) {
      if (isAbortError(error)) throw error;
      logger.error(`[SearchService] ${provider.bucket} provider failed`, error);
      return {
        error,
        result: {
          bucket: provider.bucket,
          documents: [],
          payload: { [provider.bucket]: [] },
        },
      };
    }
  }

  private static async getCommunityLinkedEntityIds(
    communityId: string | null | undefined,
    providers: readonly SearchProvider[],
  ): Promise<CommunityLinkedEntityIds> {
    if (!communityId) return {};
    const entityTypes = getLinkedEntityTypes(providers);
    if (entityTypes.length === 0) return {};

    // Sem os links não dá para afirmar vazio no escopo da comunidade:
    // a falha propaga (erro != vazio) em vez de fingir "sem vínculos".
    const links = await CommunityEntityLinkService.listActiveByCommunity(
      communityId,
      { entityTypes, limit: getCommunitySearchLinkLimit() },
    );
    return this.toLinkedEntityIdSet(links, entityTypes);
  }

  private static toLinkedEntityIdSet(
    links: readonly CommunityEntityLinkRecord[],
    allowedTypes: readonly SearchLinkedEntityType[],
  ): CommunityLinkedEntityIds {
    const grouped: Partial<Record<SearchLinkedEntityType, Set<string>>> = {};
    for (const link of links) {
      if (!isAllowedLinkedEntityType(link.entity_type, allowedTypes)) continue;
      appendLinkedEntityId(grouped, link.entity_type, link.entity_id);
    }
    return grouped;
  }

  private static mergeProviderResults(
    outcomes: readonly { result: SearchProviderResult; error?: unknown }[],
  ): SearchResults {
    const merged = this.emptyResults();
    for (const { result, error } of outcomes) {
      Object.assign(merged, result.payload);
      merged.documents.push(...result.documents);
      if (error) merged.failedBuckets.push(result.bucket);
      if (result.truncation) merged.truncatedBuckets.push(result.truncation);
    }
    merged.total = merged.documents.length;
    return merged;
  }

  private static emptyResults(): SearchResults {
    return {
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
      failedBuckets: [],
      truncatedBuckets: [],
    };
  }

  static getSearchSuggestions(
    providerBuckets: readonly SearchBucket[] = [],
    excludeTerms: readonly string[] = [],
  ): string[] {
    const authorizedBuckets = new Set(providerBuckets);
    // Sugestão não duplica termo já exibido no histórico (mesma chave
    // de dedupe: caixa, acento e espaço não diferenciam).
    const excludedKeys = new Set(excludeTerms.map(historyDedupeKey));
    return SEARCH_SUGGESTION_BUCKET_ORDER.flatMap((bucket) =>
      authorizedBuckets.has(bucket)
        ? getSearchSuggestionsForBucket(bucket).filter(
            (suggestion) => !excludedKeys.has(historyDedupeKey(suggestion)),
          )
        : [],
    );
  }

  static saveSearchHistory(
    query: string,
    scope: SearchHistoryScope = "global",
  ): void {
    saveSearchHistory(query, scope);
  }

  static getSearchHistory(scope: SearchHistoryScope = "global"): string[] {
    return getSearchHistory(scope);
  }

  static clearSearchHistory(scope: SearchHistoryScope = "global"): void {
    clearSearchHistory(scope);
  }
}
