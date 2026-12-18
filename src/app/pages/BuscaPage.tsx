import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  Home,
  Loader2,
  Map,
  MapPin,
  MessageSquare,
  Search,
  SlidersHorizontal,
  Store,
  Tag,
  Users,
  UtensilsCrossed,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import {
  TerritorySectionHeading,
  TerritoryState,
  TerritorySurface,
  TerritoryTopbar,
} from "@/app/components/territory-vivo";
import { isProductModuleEnabled } from "@/shared/config/lifecycleRegistry";
import type { ProductModuleKey } from "@/shared/config/productModuleRegistry";
import { getActiveSearchProviderBuckets } from "@/app/config/searchProviderScope";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { usePublicBrowsingCity } from "@/core/location/hooks/usePublicBrowsingCity";
import type { TerritoryFilter } from "@/core/location/types";
import { mapEntityProjection } from "@/core/maps";
import type { MapMarker } from "@/core/maps/types/core";
import { useUnifiedNotifications } from "@/core/notifications/useUnifiedNotifications";
import { professionalPublicRoutes } from "@/core/professional/routes/professionalPublicRoutes";
import {
  TERRITORY_RESOLVE_STATUS,
  useResolveTerritoryFromUrl,
} from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import {
  buildModuleTerritoryUrl,
  buildPublicTerritoryBaseUrlFromInput,
  MODULE_SLUGS,
} from "@/core/routing/utils/territoryUrls";
import type {
  SearchBucket,
  SearchBucketTruncation,
  SearchCategory,
  SearchDocument,
} from "@/core/search";
import { useGlobalSearch } from "@/core/search/hooks/useGlobalSearch";
import { useSessionContext } from "@/core/session";
import { useBusinessNavigation } from "@/core/business/hooks/useBusinessNavigation";
import { BusinessLogo } from "@/shared/components/ui/business-logo";
import { SEO } from "@/shared/components/seo/SEO";
import {
  AGENDA_PUBLIC_PATH,
  APP_MODULE_SLUGS,
  buildAppModulePath,
} from "@/shared/config/moduleSlugs";
import { EntityStatus } from "@/shared/types/enums";
import { cn } from "@/shared/utils/cn";

const TerritoryMapPreview = lazy(
  () => import("@/app/components/territory-vivo/TerritoryMapPreview"),
);

interface FilterOption {
  id: SearchCategory;
  label: string;
  icon: LucideIcon;
  providerBucket?: SearchBucket;
}

interface BusinessSearchItem {
  id: string;
  name: string;
  target_url?: string | null;
  logo_url?: string | null;
  category?: string | null;
  neighborhood?: string | null;
  description?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  rating?: number | null;
}

interface ProfessionalSearchItem {
  id: string;
  name: string;
  target_url?: string | null;
  logo_url?: string | null;
  category?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  description?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  rating?: number | null;
  total_reviews?: number | null;
}

interface SearchResultsViewModel {
  documents: SearchDocument[];
  businesses: BusinessSearchItem[];
  professionals: ProfessionalSearchItem[];
  total: number;
  truncatedBuckets: SearchBucketTruncation[];
}

const SEARCH_BUCKET_LABEL: Record<SearchBucket, string> = {
  communities: "Comunidades",
  businesses: "Negócios",
  professionals: "Serviços",
  opportunities: "Oportunidades",
  classifieds: "Classificados",
  events: "Eventos",
  posts: "Posts",
};

/** Aviso honesto de corte (onda 285B): sem total inventado. */
function truncationNotice(
  truncatedBuckets: readonly SearchBucketTruncation[],
): string | null {
  if (truncatedBuckets.length === 0) return null;
  const parts = truncatedBuckets.map((truncation) =>
    truncation.certainty === "proven"
      ? `há mais resultados além dos primeiros ${truncation.limit} em ${SEARCH_BUCKET_LABEL[truncation.bucket]}`
      : `mostrando até ${truncation.limit} em ${SEARCH_BUCKET_LABEL[truncation.bucket]} e pode haver mais resultados`,
  );
  return `Resultados parciais: ${parts.join("; ")}. Refine a busca para ver outros itens.`;
}

/** Aviso honesto de falha parcial (302B): nomeia os buckets que falharam. */
function failedBucketsNotice(
  failedBuckets: readonly SearchBucket[],
): string | null {
  if (failedBuckets.length === 0) return null;
  const labels = failedBuckets.map((bucket) => SEARCH_BUCKET_LABEL[bucket]);
  return `Resultados parciais: não foi possível buscar em ${labels.join(", ")} agora. Tente novamente em instantes.`;
}

const SEARCH_DOCUMENT_BUCKET: Record<
  SearchDocument["type"],
  SearchBucket | null
> = {
  community: "communities",
  business: "businesses",
  professional: "professionals",
  opportunity: "opportunities",
  classified: "classifieds",
  event: "events",
  post: "posts",
  coupon: null,
};

function isVisibleSearchDocument(
  document: SearchDocument,
  activeBuckets: ReadonlySet<SearchBucket>,
): boolean {
  const bucket = SEARCH_DOCUMENT_BUCKET[document.type];
  return bucket !== null && activeBuckets.has(bucket);
}

const FILTER_DEFINITIONS: readonly FilterOption[] = [
  { id: "all", label: "Todos", icon: Search },
  { id: "communities", label: "Comunidades", icon: Users, providerBucket: "communities" },
  { id: "businesses", label: "Negócios", icon: Store, providerBucket: "businesses" },
  { id: "professionals", label: "Serviços", icon: Wrench, providerBucket: "professionals" },
  { id: "events", label: "Eventos", icon: CalendarDays, providerBucket: "events" },
  { id: "classifieds", label: "Classificados", icon: Tag, providerBucket: "classifieds" },
  { id: "opportunities", label: "Oportunidades", icon: BriefcaseBusiness, providerBucket: "opportunities" },
  { id: "posts", label: "Posts", icon: MessageSquare, providerBucket: "posts" },
];

const PRIMARY_FILTER_IDS: SearchCategory[] = [
  "all",
  "businesses",
  "professionals",
  "classifieds",
];

/**
 * Ordenação SSOT da Busca (cliente): "relevance" preserva a ordem do
 * provider (é ele quem ranqueia); "name" ordena por nome TODAS as
 * coleções exibidas — negócios, profissionais e documentos.
 */
export type BuscaSortOrder = "relevance" | "name";

export function sortBuscaByName<T>(
  items: readonly T[],
  sortOrder: BuscaSortOrder,
  getName: (item: T) => string,
): T[] {
  if (sortOrder !== "name") return [...items];
  return [...items].sort((left, right) =>
    getName(left).localeCompare(getName(right), "pt-BR"),
  );
}

function titleCase(value: string): string {
  const minorWords = new Set(["a", "as", "da", "das", "de", "do", "dos", "e"]);
  return value
    .replace(/-/g, " ")
    .toLocaleLowerCase("pt-BR")
    .split(" ")
    .map((word, index) =>
      index > 0 && minorWords.has(word)
        ? word
        : word.replace(/^\p{L}/u, (letter) =>
            letter.toLocaleUpperCase("pt-BR"),
          ),
    )
    .join(" ");
}

export default function BuscaPage({ embedded = false }: { embedded?: boolean } = {}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, city, territorySlug } = useParams<{
    state?: string;
    city?: string;
    territorySlug?: string;
  }>();
  const { active } = usePublicBrowsingCity();
  const { user } = useSessionContext();
  const { unreadCount } = useUnifiedNotifications();
  const { navigateToBusiness } = useBusinessNavigation();
  const [activeFilter, setActiveFilter] = useState<SearchCategory>("all");
  const [sortOrder, setSortOrder] = useState<BuscaSortOrder>(
    "relevance",
  );
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const activeSearchProviderBuckets = useMemo(
    () => getActiveSearchProviderBuckets(),
    [],
  );
  const activeSearchBucketSet = useMemo(
    () => new Set(activeSearchProviderBuckets),
    [activeSearchProviderBuckets],
  );
  const filters = useMemo(
    () =>
      FILTER_DEFINITIONS.filter(
        (filter) =>
          !filter.providerBucket ||
          activeSearchBucketSet.has(filter.providerBucket),
      ),
    [activeSearchBucketSet],
  );
  const extraFilters = useMemo(
    () => filters.filter((filter) => !PRIMARY_FILTER_IDS.includes(filter.id)),
    [filters],
  );
  // Filtro fora do escopo ativo (módulo pausado) não pode seguir buscando
  // uma categoria invisível: volta para "all".
  useEffect(() => {
    if (!filters.some((filter) => filter.id === activeFilter)) {
      setActiveFilter("all");
    }
  }, [activeFilter, filters]);
  const initialQuery = searchParams.get("q")?.trim() ?? "";
  const territoryResolution = useResolveTerritoryFromUrl();
  const moduleTerritory = useModuleTerritoryFilter({
    nearbyEnabled: false,
    routeResolved: territoryResolution.resolved,
    includeDescendants: true,
  });
  const routeResolvePending =
    Boolean(state && city) &&
    (territoryResolution.status === TERRITORY_RESOLVE_STATUS.IDLE ||
      territoryResolution.status === TERRITORY_RESOLVE_STATUS.LOADING);
  const searchEnabled = !routeResolvePending && !moduleTerritory.isLoading;
  const territoryFilterKey = JSON.stringify(
    moduleTerritory.territoryFilter ?? null,
  );
  const searchTerritoryFilter = useMemo<TerritoryFilter | undefined>(() => {
    const parsed = JSON.parse(territoryFilterKey) as TerritoryFilter | null;
    return parsed ?? undefined;
  }, [territoryFilterKey]);

  const {
    query,
    setQuery,
    updateFilters,
    results,
    isLoading,
    error: searchError,
    refetch: refetchSearch,
    suggestions,
    history,
  } = useGlobalSearch(
    initialQuery,
    { category: activeFilter, territoryFilter: searchTerritoryFilter },
    {
      enabled: searchEnabled,
      providerBuckets: activeSearchProviderBuckets,
    },
  );

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery, setQuery]);

  useEffect(() => {
    if (!searchEnabled) return;
    updateFilters({
      category: activeFilter,
      territoryFilter: searchTerritoryFilter,
    });
  }, [
    activeFilter,
    searchEnabled,
    searchTerritoryFilter,
    updateFilters,
  ]);

  const stateSlug = state ?? active.state;
  const citySlug = city ?? active.city;
  const territoryBase = buildPublicTerritoryBaseUrlFromInput(
    stateSlug,
    citySlug,
    territorySlug,
  );
  const territoryName = territorySlug
    ? moduleTerritory.displayLabel || titleCase(territorySlug)
    : moduleTerritory.displayLabel || titleCase(citySlug);
  const contextLabel = territorySlug
    ? `${titleCase(citySlug)}, ${stateSlug.toLocaleUpperCase("pt-BR")}`
    : `${stateSlug.toLocaleUpperCase("pt-BR")} · visão ampla da cidade`;

  const moduleUrls = useMemo(
    () => ({
      home: territoryBase,
      business: buildModuleTerritoryUrl(MODULE_SLUGS.business, territoryBase),
      services: buildModuleTerritoryUrl(MODULE_SLUGS.services, territoryBase),
      gastronomy: buildModuleTerritoryUrl(
        MODULE_SLUGS.gastronomy,
        territoryBase,
      ),
      classifieds: buildModuleTerritoryUrl(
        MODULE_SLUGS.classifieds,
        territoryBase,
      ),
      // Agenda do portal e o destino vivo; nao existe rota territorial de eventos.
      events: AGENDA_PUBLIC_PATH,
      jobs: buildModuleTerritoryUrl(MODULE_SLUGS.jobs, territoryBase),
      map: buildModuleTerritoryUrl(MODULE_SLUGS.map, territoryBase),
      search: buildModuleTerritoryUrl(MODULE_SLUGS.search, territoryBase),
      education: buildModuleTerritoryUrl(MODULE_SLUGS.education, territoryBase),
      // Pre-flip Comunidade: URL canonica derivada do slug SSOT; a colecao
      // abaixo so aparece quando o registry ativar "community".
      community: buildModuleTerritoryUrl(MODULE_SLUGS.community, territoryBase),
    }),
    [territoryBase],
  );

  const displayResults = useMemo<SearchResultsViewModel>(() => {
    const documents = results.documents.filter((document) =>
      isVisibleSearchDocument(document, activeSearchBucketSet),
    );
    const businessDocumentUrls = new globalThis.Map(
      documents
        .filter(
          (document) =>
            document.type === "business" && Boolean(document.url),
        )
        .map((document) => [document.id, document.url] as const),
    );
    const businesses = activeSearchBucketSet.has("businesses")
      ? results.businesses.map((business) => ({
          id: business.id,
          name: business.name,
          target_url: businessDocumentUrls.get(business.id) ?? null,
          logo_url: business.logo_url,
          category: business.category,
          neighborhood: business.location?.name ?? business.business_city,
          description: business.description,
          latitude: business.address?.latitude,
          longitude: business.address?.longitude,
          rating: business.rating,
        }))
      : [];
    const professionals = activeSearchBucketSet.has("professionals")
      ? results.professionals.map((professional) => ({
          id: professional.id,
          name: professional.name,
          target_url: professional.target_url,
          logo_url: professional.logo_url,
          category: professional.category,
          neighborhood: professional.neighborhood,
          city: professional.city,
          description: professional.description,
          latitude: professional.latitude,
          longitude: professional.longitude,
          rating: professional.rating,
          total_reviews: professional.total_reviews,
        }))
      : [];
    const sortedDocuments = sortBuscaByName(
      documents,
      sortOrder,
      (document) => document.title,
    );
    const sortedBusinesses = sortBuscaByName(
      businesses,
      sortOrder,
      (business) => business.name,
    );
    const sortedProfessionals = sortBuscaByName(
      professionals,
      sortOrder,
      (professional) => professional.name,
    );
    const genericDocumentCount = documents.filter(
      (document) =>
        document.type !== "business" && document.type !== "professional",
    ).length;

    return {
      documents: sortedDocuments,
      businesses: sortedBusinesses,
      professionals: sortedProfessionals,
      total: genericDocumentCount + businesses.length + professionals.length,
      truncatedBuckets: (results.truncatedBuckets ?? []).filter((truncation) =>
        activeSearchBucketSet.has(truncation.bucket),
      ),
    };
  }, [activeSearchBucketSet, results, sortOrder]);

  // Erro != vazio (283B): falha total ou parcial (failedBuckets)
  // nunca exibida como "nenhum resultado".
  const failedBuckets = (results.failedBuckets ?? []).filter((bucket) =>
    activeSearchBucketSet.has(bucket),
  );
  const hasSearchFailure = Boolean(searchError) || failedBuckets.length > 0;

  const resultMarkers = useMemo<MapMarker[]>(() => {
    const businessMarkers = displayResults.businesses.flatMap((business) => {
      if (
        typeof business.latitude !== "number" ||
        typeof business.longitude !== "number"
      ) {
        return [];
      }

      const marker = mapEntityProjection.projectEntity(
        {
          id: `business-${business.id}`,
          name: business.name,
          latitude: business.latitude,
          longitude: business.longitude,
          status: EntityStatus.ACTIVE,
          category: business.category,
          description: business.description,
        },
        "business",
        { includeMetadata: true },
      );

      return marker ? [marker] : [];
    });

    const professionalMarkers = displayResults.professionals.flatMap(
      (professional) => {
        if (
          typeof professional.latitude !== "number" ||
          typeof professional.longitude !== "number"
        ) {
          return [];
        }

        const marker = mapEntityProjection.projectEntity(
          {
            id: `professional-${professional.id}`,
            name: professional.name,
            latitude: professional.latitude,
            longitude: professional.longitude,
            status: EntityStatus.ACTIVE,
            category: professional.category,
            description: professional.description,
            url: professional.target_url ?? undefined,
          },
          "professional",
          { includeMetadata: true },
        );

        return marker ? [marker] : [];
      },
    );

    return [...businessMarkers, ...professionalMarkers];
  }, [displayResults]);

  const featuredMapResult = useMemo(() => {
    const professional = displayResults.professionals[0];
    if (professional) {
      return {
        title: professional.name,
        subtitle: professional.neighborhood ?? professional.city ?? territoryName,
        href: professional.target_url || professionalPublicRoutes.home(),
        imageUrl: professional.logo_url,
        actionLabel: "Ver profissional",
      };
    }

    const business = displayResults.businesses[0];
    if (business) {
      return {
        title: business.name,
        subtitle: business.neighborhood ?? territoryName,
        href: business.target_url ?? moduleUrls.business,
        imageUrl: business.logo_url,
        actionLabel: "Ver negócio",
      };
    }

    return undefined;
  }, [displayResults, moduleUrls.business, territoryName]);

  const handleMapMarkerClick = (markerId: string) => {
    if (markerId.startsWith("business-")) {
      const businessId = markerId.slice("business-".length);
      if (businessId) {
        void navigateToBusiness({ id: businessId });
      }
      return;
    }

    if (markerId.startsWith("professional-")) {
      const professionalId = markerId.slice("professional-".length);
      const professional = displayResults.professionals.find(
        (item) => item.id === professionalId,
      );
      if (professional) {
        navigate(
          professional.target_url || professionalPublicRoutes.home(),
        );
      }
    }
  };

  const collections = useMemo(() => {
    const items: Array<{
      label: string;
      description: string;
      href: string;
      icon: LucideIcon;
      tone: string;
      surface?: ProductModuleKey;
    }> = [
      {
        label: "Comunidade",
        description: "Feed e grupos do território",
        href: moduleUrls.community,
        icon: Users,
        tone: "bg-[hsl(var(--category-discussion)/0.14)] text-category-discussion",
        surface: "community",
      },
      {
        label: "Empresas",
        description: "Comércio local cadastrado",
        href: moduleUrls.business,
        icon: Store,
        tone: "bg-[hsl(var(--category-business)/0.14)] text-category-business",
        surface: "business",
      },
      {
        label: "Serviços",
        description: "Profissionais e soluções",
        href: moduleUrls.services,
        icon: Wrench,
        tone: "bg-[hsl(var(--category-discussion)/0.14)] text-category-discussion",
        surface: "services",
      },
      {
        label: "Gastronomia",
        description: "Onde comer por perto",
        href: moduleUrls.gastronomy,
        icon: UtensilsCrossed,
        tone: "bg-[hsl(var(--category-gastronomy)/0.14)] text-category-gastronomy",
        surface: "gastronomy",
      },
      {
        label: "Classificados",
        description: "Comprar, vender e circular",
        href: moduleUrls.classifieds,
        icon: Tag,
        tone: "bg-[hsl(var(--category-classified)/0.15)] text-category-classified",
        surface: "classifieds",
      },
      {
        label: "Eventos",
        description: "Agenda ainda válida",
        href: moduleUrls.events,
        icon: CalendarDays,
        tone: "bg-[hsl(var(--category-event)/0.14)] text-category-event",
        surface: "events",
      },
      {
        label: "Oportunidades",
        description: "Vagas disponíveis",
        href: moduleUrls.jobs,
        icon: BriefcaseBusiness,
        tone: "bg-[hsl(var(--category-poll)/0.14)] text-category-poll",
        surface: "jobs",
      },
    ];
    return items.filter(
      (item) => !item.surface || isProductModuleEnabled(item.surface),
    );
  }, [moduleUrls]);

  const handleFilterChange = (filter: SearchCategory) => {
    setActiveFilter(filter);
  };

  const hasActiveFilterOrSort =
    activeFilter !== "all" || sortOrder !== "relevance";
  const handleClearFilters = () => {
    setActiveFilter("all");
    setSortOrder("relevance");
  };

  const toggleFilterMenu = () => setIsFilterMenuOpen((isOpen) => !isOpen);
  // Embutida no portal territorial, a página do portal já é dona do landmark <main>.
  const ContentElement = embedded ? "div" : "main";

  return (
    <div className="min-h-[100dvh] text-territory-ink">
      {!embedded ? (
        <SEO title="Busca" url={buildAppModulePath(APP_MODULE_SLUGS.search)} />
      ) : null}
      {!embedded ? (
        <TerritoryTopbar
          territoryName={territoryName}
          contextLabel={contextLabel}
          isAuthenticated={Boolean(user)}
          unreadCount={unreadCount}
          searchHref={moduleUrls.search}
          searchLabel="O que você procura por aqui?"
          flushDesktop
        />
      ) : null}

      <ContentElement
        id={embedded ? undefined : "main-content"}
        tabIndex={embedded ? undefined : -1}
        className={
          embedded
            ? "mx-auto w-[min(100%_-_1.5rem,94rem)] pb-24 pt-5 sm:w-[min(100%_-_3rem,94rem)] lg:pb-10"
            : "w-full max-w-[58rem] px-5 pb-24 pt-4 sm:px-6 sm:pt-5 lg:px-5 lg:pb-10"
        }
      >
        {!embedded ? (
          <header className="relative">
            <div className="pr-0 md:pr-0">
              <h1 className="font-heading text-[2rem] font-bold leading-[1.08] tracking-[-0.04em] text-territory-ink sm:text-4xl">
                Busca
              </h1>
              <p className="mt-2 hidden text-[0.9375rem] leading-6 text-territory-muted sm:block sm:text-base">
                Encontre empresas no seu território.
              </p>
            </div>
            {extraFilters.length > 0 ? (
            <button
              type="button"
              onClick={toggleFilterMenu}
              aria-expanded={isFilterMenuOpen}
              className="absolute right-0 top-0 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-territory-border bg-territory-surface px-3 text-sm font-semibold text-territory-ink hover:border-territory-brand/45 md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Filtros
              {activeFilter !== "all" ? (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-territory-sun px-1 text-xs font-bold text-territory-ink">
                  1
                </span>
              ) : null}
            </button>
            ) : null}
          </header>
        ) : null}

        <nav
          id="search-filter-tabs"
          className="mt-0 border-b border-territory-border md:mt-2"
          aria-label="Categorias da busca"
        >
          <div className="flex gap-6 overflow-x-auto scrollbar-hide sm:gap-8">
            {filters.filter((filter) => PRIMARY_FILTER_IDS.includes(filter.id)).map(
              (filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => handleFilterChange(filter.id)}
                  className={cn(
                    "relative min-h-10 shrink-0 whitespace-nowrap px-0.5 text-sm font-medium text-territory-muted transition-colors after:absolute after:inset-x-0 after:bottom-[-1px] after:h-0.5 after:rounded-full after:bg-transparent hover:text-territory-ink",
                    activeFilter === filter.id &&
                      "font-bold text-territory-brand after:bg-territory-brand",
                  )}
                  aria-pressed={activeFilter === filter.id}
                >
                  {filter.label}
                </button>
              ),
            )}
            {isProductModuleEnabled("education") ? (
              <Link
                to={moduleUrls.education}
                className="relative hidden min-h-10 shrink-0 items-center whitespace-nowrap px-0.5 text-sm font-medium text-territory-muted transition-colors hover:text-territory-ink md:inline-flex"
              >
                Educação
              </Link>
            ) : null}
          </div>
        </nav>

        <div className="relative mt-3 flex flex-wrap items-center gap-2 md:mt-3">
          {extraFilters.length > 0 ? (
            <button
              type="button"
              onClick={toggleFilterMenu}
              aria-expanded={isFilterMenuOpen}
              className={cn(
                "min-h-10 items-center gap-2 rounded-xl border border-territory-border bg-territory-surface px-3 text-sm font-semibold text-territory-ink hover:border-territory-brand/45",
                embedded ? "inline-flex" : "hidden md:inline-flex",
              )}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Filtros
            </button>
          ) : null}
          {activeFilter !== "all" ? (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex min-h-8 items-center gap-2 rounded-full bg-territory-brand/10 px-3 text-sm font-semibold text-territory-brand hover:bg-territory-brand/15"
            >
              {filters.find((filter) => filter.id === activeFilter)?.label}
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
          {hasActiveFilterOrSort ? (
            <button
              type="button"
              onClick={handleClearFilters}
              className="min-h-8 px-2 text-sm font-semibold text-territory-brand underline decoration-territory-brand/45 underline-offset-4 hover:text-territory-brand-strong"
          >
              Limpar
            </button>
          ) : null}
          {query && displayResults.total > 1 ? (
          <label className="relative ml-auto inline-flex min-h-10 items-center">
            <span className="sr-only">Ordenar resultados</span>
            <select
              value={sortOrder}
              onChange={(event) =>
                setSortOrder(event.target.value as BuscaSortOrder)
              }
              className="hidden h-10 appearance-none rounded-xl border border-territory-border bg-territory-surface py-0 pl-3 pr-9 text-sm font-medium text-territory-ink outline-none hover:border-territory-brand/45 focus:border-territory-brand focus:ring-2 focus:ring-territory-brand/20 md:block"
            >
              <option value="relevance">Relevância</option>
              <option value="name">Nome</option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 hidden h-4 w-4 text-territory-muted md:block"
              aria-hidden="true"
            />
          </label>
          ) : null}
          {isFilterMenuOpen && extraFilters.length > 0 ? (
            <div className="absolute left-0 top-12 z-20 w-full max-w-sm rounded-2xl border border-territory-border bg-territory-surface p-4 shadow-territory-highlight">
              <p className="text-sm font-bold text-territory-ink">Mais filtros</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {extraFilters.map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => {
                      handleFilterChange(filter.id);
                      setIsFilterMenuOpen(false);
                    }}
                    className={cn(
                      "min-h-10 rounded-xl border px-3 text-sm font-semibold",
                      activeFilter === filter.id
                        ? "border-territory-brand bg-territory-brand text-[hsl(var(--territory-canvas))]"
                        : "border-territory-border bg-territory-raised text-territory-ink hover:border-territory-brand/45",
                    )}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:items-start xl:gap-4">
          <section className="min-w-0">
            {!query ? (
              <ExploreStart
                collections={collections}
                suggestions={suggestions}
                history={history}
                onSuggestionClick={(suggestion) => {
                  setQuery(suggestion);
                  setSearchParams({ q: suggestion });
                }}
              />
            ) : query.trim().length < 2 ? (
              <TerritoryState
                icon={<Search className="h-5 w-5" aria-hidden="true" />}
                title="Digite pelo menos 2 caracteres para buscar."
                description="Um termo muito curto não é uma busca vazia — complete o que você procura."
              />
            ) : isLoading || !searchEnabled ? (
              <LoadingState />
            ) : displayResults.total === 0 && hasSearchFailure ? (
              <div className="grid gap-3">
                <TerritoryState
                  role="alert"
                  testId="busca-erro"
                  icon={<Search className="h-5 w-5" aria-hidden="true" />}
                  title="Não foi possível buscar agora."
                  description="A busca falhou — isso não significa que não haja resultados. Tente de novo em instantes."
                  secondaryAction={{
                    label: "Voltar ao território",
                    href: moduleUrls.home,
                  }}
                />
                <button
                  type="button"
                  onClick={() => void refetchSearch()}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-territory-brand px-4 text-sm font-semibold text-[hsl(var(--territory-canvas))] hover:bg-territory-brand-strong"
                >
                  Tentar de novo
                </button>
              </div>
            ) : displayResults.total === 0 &&
              displayResults.truncatedBuckets.length > 0 ? (
              <TerritoryState
                icon={<Search className="h-5 w-5" aria-hidden="true" />}
                title={`Resultados parciais para “${query}”.`}
                description={
                  truncationNotice(displayResults.truncatedBuckets) ??
                  "Refine a busca para ver outros itens."
                }
                primaryAction={{ label: "Ver mapa", href: moduleUrls.map }}
                secondaryAction={{
                  label: "Voltar ao território",
                  href: moduleUrls.home,
                }}
              />
            ) : displayResults.total === 0 ? (
              <TerritoryState
                icon={<Search className="h-5 w-5" aria-hidden="true" />}
                title={`Nenhum resultado para “${query}”.`}
                description="Tente outro termo, ajuste a categoria ou continue pelo mapa."
                primaryAction={{ label: "Ver mapa", href: moduleUrls.map }}
                secondaryAction={{
                  label: "Voltar ao território",
                  href: moduleUrls.home,
                }}
              />
            ) : (
              <>
                {hasSearchFailure ? (
                  <p
                    role="alert"
                    data-testid="busca-parcial"
                    className="mb-3 rounded-xl border border-territory-border bg-territory-surface px-4 py-3 text-sm text-territory-ink"
                  >
                    {failedBucketsNotice(failedBuckets) ??
                      "Parte da busca não respondeu — estes resultados podem estar incompletos."}{" "}
                    <button
                      type="button"
                      onClick={() => void refetchSearch()}
                      className="font-semibold text-territory-brand underline underline-offset-4"
                    >
                      Tentar de novo
                    </button>
                  </p>
                ) : null}
                <ResultsView
                  results={displayResults}
                  query={query}
                  territoryName={territoryName}
                  activeFilter={activeFilter}
                  sortOrder={sortOrder}
                  onSortOrderChange={setSortOrder}
                  mapHref={moduleUrls.map}
                  onBusinessClick={navigateToBusiness}
                  onProfessionalClick={(professional) =>
                    navigate(
                      professional.target_url ||
                        professionalPublicRoutes.home(),
                    )
                  }
                  onDocumentClick={(document) => {
                    if (document.url) navigate(document.url);
                  }}
                />
              </>
            )}
          </section>

          <aside
            className="hidden min-w-0 xl:sticky xl:top-24 xl:block"
            aria-label="Resultados no mapa"
          >
            <DeferredMapPreview territoryName={territoryName}>
              <TerritoryMapPreview
                resolved={territoryResolution.resolved ?? null}
                mapHref={moduleUrls.map}
                territoryName={territoryName}
                title="Resultados no mapa"
                markers={resultMarkers}
                featuredResult={featuredMapResult}
                onMarkerClick={handleMapMarkerClick}
                showNavigationControls
                navigationControlPosition="top-right"
                fitTerritoryBounds
                mapHeightClassName="h-[31rem]"
              />
            </DeferredMapPreview>
          </aside>
        </div>

        {query ? (
          <Link
            to={moduleUrls.map}
            className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-30 mx-auto inline-flex min-h-11 w-fit items-center gap-2 rounded-full bg-territory-brand px-4 text-sm font-bold text-[hsl(var(--territory-canvas))] shadow-territory-highlight hover:bg-territory-brand-strong xl:hidden"
          >
            <Map className="h-4 w-4" aria-hidden="true" />
            Ver no mapa
          </Link>
        ) : null}
      </ContentElement>
    </div>
  );
}

function DeferredMapPreview({
  territoryName,
  children,
}: {
  territoryName: string;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isNearViewport, setIsNearViewport] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!("IntersectionObserver" in window)) {
      setIsNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setIsNearViewport(true);
        observer.disconnect();
      },
      { rootMargin: "240px" },
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef}>
      {isNearViewport ? (
        <Suspense
          fallback={<MapPreviewSkeleton territoryName={territoryName} />}
        >
          {children}
        </Suspense>
      ) : (
        <MapPreviewSkeleton territoryName={territoryName} />
      )}
    </div>
  );
}

function ExploreStart({
  collections,
  suggestions,
  history,
  onSuggestionClick,
}: {
  collections: Array<{
    label: string;
    description: string;
    href: string;
    icon: LucideIcon;
    tone: string;
  }>;
  suggestions: string[];
  history: string[];
  onSuggestionClick: (suggestion: string) => void;
}) {
  return (
    <>
      <section aria-labelledby="explore-collections-title">
        <TerritorySectionHeading
          id="explore-collections-title"
          title="Explorar por intenção"
          description="Escolha o que você precisa resolver por aqui."
        />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
          {collections.map((collection) => {
            const Icon = collection.icon;
            return (
              <Link
                key={collection.label}
                to={collection.href}
                className="group flex items-center gap-3 rounded-territory border border-territory-border bg-territory-surface p-4 transition-colors hover:border-territory-brand/35 hover:bg-territory-raised"
              >
                <span
                  className={cn(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
                    collection.tone,
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-territory-ink group-hover:text-territory-brand">
                    {collection.label}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-territory-muted">
                    {collection.description}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="explore-suggestions-title">
        <TerritorySectionHeading
          id="explore-suggestions-title"
          title="Começar com uma busca"
          description="Escolha uma sugestão para começar."
        />
        <TerritorySurface className="p-5 sm:p-6">
          {history.length > 0 ? (
            <SuggestionGroup
              title="Buscas recentes"
              items={history}
              onSelect={onSuggestionClick}
            />
          ) : null}
          <SuggestionGroup
            title={history.length > 0 ? "Sugestões" : "Sugestões para começar"}
            items={suggestions}
            onSelect={onSuggestionClick}
            className={
              history.length > 0
                ? "mt-5 border-t border-territory-border pt-5"
                : undefined
            }
          />
        </TerritorySurface>
      </section>
    </>
  );
}

function SuggestionGroup({
  title,
  items,
  onSelect,
  className,
}: {
  title: string;
  items: string[];
  onSelect: (item: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <h3 className="text-sm font-semibold text-territory-ink">{title}</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {items.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onSelect(item)}
            className="min-h-11 rounded-xl border border-territory-border bg-territory-raised px-3 text-sm text-territory-ink hover:border-territory-brand/35 hover:text-territory-brand"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <TerritorySurface
      className="flex min-h-56 flex-col items-center justify-center p-8"
      role="status"
    >
      <Loader2
        className="h-7 w-7 animate-spin text-territory-brand"
        aria-hidden="true"
      />
      <p className="mt-3 text-sm text-territory-muted">
        Buscando neste território…
      </p>
    </TerritorySurface>
  );
}

function MapPreviewSkeleton({ territoryName }: { territoryName: string }) {
  return (
    <div
      className="overflow-hidden rounded-territory-highlight border border-territory-border bg-territory-surface"
      aria-label={`Carregando mapa de ${territoryName}`}
    >
      <div className="h-56 animate-pulse bg-territory-raised" />
      <div className="h-20 border-t border-territory-border p-4">
        <div className="h-4 w-32 animate-pulse rounded-full bg-territory-raised" />
      </div>
    </div>
  );
}

function ResultsView({
  results,
  query,
  territoryName,
  activeFilter,
  sortOrder,
  onSortOrderChange,
  mapHref,
  onBusinessClick,
  onProfessionalClick,
  onDocumentClick,
}: {
  results: SearchResultsViewModel;
  query: string;
  territoryName: string;
  activeFilter: SearchCategory;
  sortOrder: BuscaSortOrder;
  onSortOrderChange: (value: BuscaSortOrder) => void;
  mapHref: string;
  onBusinessClick: (business: BusinessSearchItem) => void;
  onProfessionalClick: (professional: ProfessionalSearchItem) => void;
  onDocumentClick: (document: SearchDocument) => void;
}) {
  const documentSections = DOCUMENT_SECTION_ORDER.map((type) => ({
    ...DOCUMENT_SECTION_CONFIG[type],
    type,
    documents: results.documents.filter((document) => document.type === type),
  })).filter((section) => section.documents.length > 0);
  // results já chega ordenado de displayResults (SSOT); aqui só renderiza.
  const professionals = results.professionals;
  const businesses = results.businesses;
  const resultHeading =
    activeFilter === "professionals"
      ? `${pluralizeSearchTerm(query)} na comunidade`
      : `Resultados para “${query}”`;

  return (
    <div aria-live="polite">
      <header>
        <h2 className="font-heading text-[1.35rem] font-bold leading-tight tracking-[-0.03em] text-territory-ink sm:text-2xl">
          {resultHeading}
        </h2>
        <p className="mt-1 text-sm leading-6 text-territory-muted">
          No {territoryName}
        </p>
        {truncationNotice(results.truncatedBuckets) ? (
          <p
            role="note"
            className="mt-2 rounded-xl border border-territory-border bg-territory-surface px-3 py-2 text-sm leading-6 text-territory-muted"
          >
            {truncationNotice(results.truncatedBuckets)}
          </p>
        ) : null}
      </header>

      <div className="mt-0 flex items-center gap-2 sm:mt-4 md:hidden">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Ordenar resultados</span>
          <select
            value={sortOrder}
            onChange={(event) =>
              onSortOrderChange(event.target.value as BuscaSortOrder)
            }
            className="h-10 w-full appearance-none rounded-xl border border-territory-border bg-territory-surface py-0 pl-3 pr-8 text-xs font-semibold text-territory-ink outline-none focus:border-territory-brand focus:ring-2 focus:ring-territory-brand/20"
          >
            <option value="relevance">Ordenar: relevância</option>
            <option value="name">Ordenar: nome</option>
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-territory-muted"
            aria-hidden="true"
          />
        </label>
        <Link
          to={mapHref}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-territory-border bg-territory-surface px-3 text-sm font-semibold text-territory-ink hover:border-territory-brand/45"
        >
          <Map className="h-4 w-4" aria-hidden="true" />
          Mapa
        </Link>
      </div>

      <div className="mt-3 space-y-2 sm:mt-4 sm:space-y-3">
        {professionals.map((professional) => (
          <ProfessionalResultCard
            key={professional.id}
            professional={professional}
            featured={professional.id === professionals[0]?.id}
            onClick={() => onProfessionalClick(professional)}
          />
        ))}
        {businesses.map((business) => (
          <BusinessResultCard
            key={business.id}
            business={business}
            onClick={() => onBusinessClick(business)}
          />
        ))}
      </div>

      {professionals.length > 0 || businesses.length > 0 ? (
        <p className="mt-5 text-sm text-territory-muted">
          {`${results.truncatedBuckets.length > 0 ? "Mostrando " : ""}${results.total} resultado${results.total !== 1 ? "s" : ""} neste território`}
        </p>
      ) : null}

      {documentSections.length > 0 ? (
        <div className="mt-8 space-y-8">
          {documentSections.map((section) => (
            <ResultSection
              key={section.type}
              title={section.title}
              icon={section.icon}
            >
              {section.documents.map((document) => (
                <DocumentResultRow
                  key={`${document.type}-${document.id}`}
                  document={document}
                  onClick={() => onDocumentClick(document)}
                />
              ))}
            </ResultSection>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function pluralizeSearchTerm(query: string): string {
  const normalized = query.trim();
  if (!normalized) return "Resultados";
  const title = titleCase(normalized);
  if (normalized.toLocaleLowerCase("pt-BR").endsWith("s")) return title;
  return `${title}s`;
}

function ResultSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <TerritorySectionHeading title={title} className="mb-3" />
      <TerritorySurface className="p-5 sm:p-6">
        <div className="sr-only">{icon}</div>
        {children}
      </TerritorySurface>
    </section>
  );
}

function BusinessResultCard({
  business,
  onClick,
}: {
  business: BusinessSearchItem;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex w-full items-start gap-3 rounded-xl border border-territory-border bg-territory-surface p-3 text-left shadow-[0_1px_0_hsl(var(--territory-border)/0.25)] transition-colors hover:border-territory-brand/55 hover:bg-territory-raised sm:gap-4 sm:p-4"
    >
      {business.logo_url ? (
        <img
          src={business.logo_url}
          alt=""
          className="h-[4.5rem] w-[4.5rem] shrink-0 rounded-xl object-cover sm:h-20 sm:w-20"
        />
      ) : (
        <span className="flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-xl bg-territory-raised text-territory-brand sm:h-20 sm:w-20">
          <Store className="h-5 w-5" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1 pr-7">
        <span className="block truncate text-[0.9375rem] font-bold text-territory-ink group-hover:text-territory-brand sm:text-base">
          {business.name}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-xs text-territory-muted sm:mt-1 sm:text-sm">
          <span className="truncate">{business.category}</span>
          {business.neighborhood ? (
            <>
              <span>·</span>
              <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="truncate">{business.neighborhood}</span>
            </>
          ) : null}
        </span>
        <span className="mt-1 block line-clamp-2 text-xs leading-4 text-territory-ink/80 sm:mt-2 sm:text-sm sm:leading-5">
          {business.description || "Informações e serviços disponíveis por perto."}
        </span>
        <span className="mt-2 flex items-center justify-between gap-2 text-xs font-semibold text-territory-muted sm:mt-3 sm:gap-3">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <Home className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            Atende no território
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-territory-brand">
            Ver negócio
            <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          </span>
        </span>
      </span>
    </button>
  );
}

function ProfessionalResultCard({
  professional,
  featured = false,
  onClick,
}: {
  professional: ProfessionalSearchItem;
  featured?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group relative flex w-full items-start gap-3 rounded-xl border p-3 text-left shadow-[0_1px_0_hsl(var(--territory-border)/0.25)] transition-colors sm:gap-4 sm:p-4",
        featured
          ? "border-territory-brand bg-territory-brand/5 shadow-territory-highlight hover:bg-territory-brand/10"
          : "border-territory-border bg-territory-surface hover:border-territory-brand/55 hover:bg-territory-raised",
      )}
    >
      <div className="h-[4.5rem] w-[4.5rem] shrink-0 overflow-hidden rounded-xl sm:h-20 sm:w-20">
        <BusinessLogo
          name={professional.name}
          logoUrl={professional.logo_url}
          alt={professional.name}
          initialsClassName="text-lg"
        />
      </div>
      <span className="min-w-0 flex-1 pr-7">
        <span className="block truncate text-[0.9375rem] font-bold text-territory-ink group-hover:text-territory-brand sm:text-base">
          {professional.name}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-xs text-territory-muted sm:mt-1 sm:text-sm">
          <span className="truncate">{professional.category}</span>
          {professional.neighborhood || professional.city ? (
            <>
              <span>·</span>
              <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="truncate">
                {professional.neighborhood ?? professional.city}
              </span>
            </>
          ) : null}
        </span>
        <span className="mt-1 block overflow-hidden text-ellipsis whitespace-nowrap text-[0.6875rem] leading-4 text-territory-ink/80 sm:mt-2 sm:line-clamp-2 sm:whitespace-normal sm:text-sm sm:leading-5">
          {professional.description || "Soluções e atendimento para a vizinhança."}
        </span>
        <span className="mt-2 flex items-center justify-between gap-2 text-xs font-semibold text-territory-muted sm:mt-3 sm:gap-3">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <Home className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            Atende no território
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-territory-brand">
            Ver profissional
            <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          </span>
        </span>
      </span>
    </button>
  );
}

const DOCUMENT_TYPE_ICONS: Record<SearchDocument["type"], ReactNode> = {
  community: <Users className="h-5 w-5" aria-hidden="true" />,
  business: <Store className="h-5 w-5" aria-hidden="true" />,
  professional: <Wrench className="h-5 w-5" aria-hidden="true" />,
  opportunity: <BriefcaseBusiness className="h-5 w-5" aria-hidden="true" />,
  classified: <Tag className="h-5 w-5" aria-hidden="true" />,
  event: <CalendarDays className="h-5 w-5" aria-hidden="true" />,
  post: <MessageSquare className="h-5 w-5" aria-hidden="true" />,
  coupon: <Tag className="h-5 w-5" aria-hidden="true" />,
};

type GenericSearchDocumentType = Exclude<
  SearchDocument["type"],
  "business" | "professional"
>;

const DOCUMENT_SECTION_ORDER: GenericSearchDocumentType[] = [
  "community",
  "classified",
  "post",
  "event",
  "opportunity",
  "coupon",
];

const DOCUMENT_SECTION_CONFIG: Record<
  GenericSearchDocumentType,
  { title: string; icon: ReactNode }
> = {
  community: {
    title: "Comunidades",
    icon: <Users className="h-5 w-5" aria-hidden="true" />,
  },
  classified: {
    title: "Classificados",
    icon: <Tag className="h-5 w-5" aria-hidden="true" />,
  },
  post: {
    title: "Atividade pública",
    icon: <MessageSquare className="h-5 w-5" aria-hidden="true" />,
  },
  event: {
    title: "Eventos",
    icon: <CalendarDays className="h-5 w-5" aria-hidden="true" />,
  },
  opportunity: {
    title: "Oportunidades",
    icon: <BriefcaseBusiness className="h-5 w-5" aria-hidden="true" />,
  },
  coupon: {
    title: "Cupons",
    icon: <Tag className="h-5 w-5" aria-hidden="true" />,
  },
};

function DocumentResultRow({
  document,
  onClick,
}: {
  document: SearchDocument;
  onClick: () => void;
}) {
  const disabled = !document.url;
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={cn(
        "group flex w-full items-center gap-3 border-b border-territory-border/75 py-4 text-left first:pt-0 last:border-b-0 last:pb-0",
        disabled && "cursor-default opacity-75",
      )}
    >
      {document.imageUrl ? (
        <img
          src={document.imageUrl}
          alt=""
          className="h-12 w-12 shrink-0 rounded-territory object-cover"
        />
      ) : (
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-territory bg-territory-brand/12 text-territory-brand">
          {DOCUMENT_TYPE_ICONS[document.type]}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-territory-ink group-hover:text-territory-brand">
          {document.title}
        </span>
        <span className="mt-1 flex items-center gap-1 text-xs text-territory-muted">
          <span className="truncate">{document.subtitle}</span>
          {document.territoryLabel ? (
            <>
              <span>·</span>
              <MapPin className="h-3 w-3" aria-hidden="true" />
              <span className="truncate">{document.territoryLabel}</span>
            </>
          ) : null}
        </span>
        {document.description ? (
          <span className="mt-1 block line-clamp-2 text-xs leading-5 text-territory-muted">
            {document.description}
          </span>
        ) : null}
      </span>
    </button>
  );
}
