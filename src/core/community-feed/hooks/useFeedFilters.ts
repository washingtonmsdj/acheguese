import { useState, useEffect, useCallback, useMemo } from "react";
import { logger } from "@/shared/utils/logger";
/**
 * Filtros persistidos da página Community Feed.
 *
 * A persistência é por conta/perfil (`ownerProfileId`): filtro gravado por uma
 * conta no navegador nunca é herdado por outra conta/perfil que entrar
 * depois no mesmo aparelho. Sem `ownerProfileId`, o escopo é o anônimo, também
 * isolado. A antiga chave global sem escopo não é lida (sem legado).
 */

export type LocationScope = "city" | "neighborhood" | "street";
export type SortBy = "recentes" | "populares" | "mais_comentados";

export interface CommunityFilters {
  locationScope: LocationScope;
  sortBy: SortBy;
  tagFilter: string | null;
  postTypeFilter: "Pergunta" | "Alerta" | "Discussão" | "Recomendação" | null;
}

const STORAGE_KEY_PREFIX = "community_filters_v2";
const DEBOUNCE_DELAY = 300;

const DEFAULT_FILTERS: CommunityFilters = {
  locationScope: "neighborhood",
  sortBy: "recentes",
  tagFilter: null,
  postTypeFilter: null,
};

const LOCATION_SCOPES: readonly LocationScope[] = [
  "city",
  "neighborhood",
  "street",
];
const SORT_OPTIONS: readonly SortBy[] = [
  "recentes",
  "populares",
  "mais_comentados",
];
const POST_TYPE_OPTIONS: readonly NonNullable<
  CommunityFilters["postTypeFilter"]
>[] = ["Pergunta", "Alerta", "Discussão", "Recomendação"];

function storageKeyFor(ownerProfileId: string | null | undefined): string {
  const scope = ownerProfileId?.trim() ? ownerProfileId.trim() : "anon";
  return `${STORAGE_KEY_PREFIX}:${scope}`;
}

/**
 * Normaliza o snapshot persistido campo a campo: valor inválido cai no
 * padrão daquele campo sem derrubar os demais, e campo estranho não entra.
 */
function normalizeFilters(value: unknown): CommunityFilters {
  if (!value || typeof value !== "object") return { ...DEFAULT_FILTERS };
  const candidate = value as Partial<Record<keyof CommunityFilters, unknown>>;
  const tag =
    typeof candidate.tagFilter === "string" ? candidate.tagFilter.trim() : "";
  return {
    locationScope: LOCATION_SCOPES.includes(
      candidate.locationScope as LocationScope,
    )
      ? (candidate.locationScope as LocationScope)
      : DEFAULT_FILTERS.locationScope,
    sortBy: SORT_OPTIONS.includes(candidate.sortBy as SortBy)
      ? (candidate.sortBy as SortBy)
      : DEFAULT_FILTERS.sortBy,
    tagFilter: tag ? tag : null,
    postTypeFilter: POST_TYPE_OPTIONS.includes(
      candidate.postTypeFilter as NonNullable<
        CommunityFilters["postTypeFilter"]
      >,
    )
      ? (candidate.postTypeFilter as CommunityFilters["postTypeFilter"])
      : null,
  };
}

function loadFilters(ownerProfileId: string | null | undefined): CommunityFilters {
  try {
    const saved = localStorage.getItem(storageKeyFor(ownerProfileId));
    if (saved) return normalizeFilters(JSON.parse(saved));
  } catch (error) {
    logger.warn("Error loading filters from localStorage:", error);
  }
  return { ...DEFAULT_FILTERS };
}

export function useCommunityFilters(ownerProfileId?: string | null) {
  const [filters, setFilters] = useState<CommunityFilters>(() =>
    loadFilters(ownerProfileId),
  );
  const [debouncedFilters, setDebouncedFilters] =
    useState<CommunityFilters>(filters);
  const [loadedOwnerProfileId, setLoadedOwnerProfileId] = useState(ownerProfileId ?? null);

  // Troca de conta/perfil: recarrega o escopo novo já no render (sem
  // flash do filtro anterior e sem gravar o filtro da conta antiga na
  // chave da nova).
  if ((ownerProfileId ?? null) !== loadedOwnerProfileId) {
    const next = loadFilters(ownerProfileId);
    setLoadedOwnerProfileId(ownerProfileId ?? null);
    setFilters(next);
    setDebouncedFilters(next);
  }

  useEffect(() => {
    const timeoutId = setTimeout(
      () => setDebouncedFilters(filters),
      DEBOUNCE_DELAY,
    );
    return () => clearTimeout(timeoutId);
  }, [filters]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      try {
        localStorage.setItem(storageKeyFor(ownerProfileId), JSON.stringify(filters));
      } catch (error) {
        logger.warn("Error saving filters to localStorage:", error);
      }
    }, 100);
    return () => clearTimeout(timeoutId);
  }, [filters, ownerProfileId]);

  const setLocationScope = useCallback((scope: LocationScope) => {
    setFilters((prev) =>
      prev.locationScope === scope ? prev : { ...prev, locationScope: scope },
    );
  }, []);

  const setSortBy = useCallback((sort: SortBy) => {
    setFilters((prev) =>
      prev.sortBy === sort ? prev : { ...prev, sortBy: sort },
    );
  }, []);

  const setTagFilter = useCallback((tag: string | null) => {
    const normalized = tag?.trim() ? tag.trim() : null;
    setFilters((prev) =>
      prev.tagFilter === normalized
        ? prev
        : { ...prev, tagFilter: normalized },
    );
  }, []);

  const setPostTypeFilter = useCallback(
    (postType: CommunityFilters["postTypeFilter"]) => {
      setFilters((prev) =>
        prev.postTypeFilter === postType
          ? prev
          : { ...prev, postTypeFilter: postType },
      );
    },
    [],
  );

  // Reset de verdade: volta ao padrão, não ao snapshot persistido.
  const resetFilters = useCallback(() => {
    setFilters({ ...DEFAULT_FILTERS });
    setDebouncedFilters({ ...DEFAULT_FILTERS });
  }, []);

  return useMemo(
    () => ({
      filters: debouncedFilters,
      immediateFilters: filters,
      setLocationScope,
      setSortBy,
      setTagFilter,
      setPostTypeFilter,
      resetFilters,
      hasActiveFilters:
        filters.tagFilter !== null ||
        filters.postTypeFilter !== null ||
        filters.sortBy !== DEFAULT_FILTERS.sortBy ||
        filters.locationScope !== DEFAULT_FILTERS.locationScope,
      isDefaultScope: filters.locationScope === DEFAULT_FILTERS.locationScope,
    }),
    [
      debouncedFilters,
      filters,
      setLocationScope,
      setSortBy,
      setTagFilter,
      setPostTypeFilter,
      resetFilters,
    ],
  );
}
