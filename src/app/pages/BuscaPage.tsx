import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  Loader2,
  Map,
  MapPin,
  MessageSquare,
  Search,
  Star,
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
} from "@/app/components/territory-vivo";
import { PublicModuleFrame } from "@/app/components/territorial";
import { isProductModuleEnabled } from "@/shared/config/lifecycleRegistry";
import type { ProductModuleKey } from "@/shared/config/productModuleRegistry";
import { getActiveSearchProviderBuckets } from "@/app/config/searchProviderScope";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { usePublicBrowsingCity } from "@/core/location/hooks/usePublicBrowsingCity";
import type { TerritoryFilter } from "@/core/location/types";
import { mapEntityProjection } from "@/core/maps";
import type { MapMarker } from "@/core/maps/types/core";
import { professionalPublicRoutes } from "@/core/professional/routes/professionalPublicRoutes";
import {
  LAUNCH_CITY_PATH,
  LAUNCH_COMMUNITY_TERRITORY_PATH,
} from "@/core/routing/config/territory";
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
import { useBusinessNavigation } from "@/core/business/hooks/useBusinessNavigation";
import { SEO } from "@/shared/components/seo/SEO";
import {
  AGENDA_PUBLIC_PATH,
  APP_MODULE_SLUGS,
  buildAppModulePath,
} from "@/shared/config/moduleSlugs";
import { BusinessTile } from "@/core/business/components/BusinessTile";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import "@/core/community-feed/styles/communityIdentity.css";
import "./BuscaPage.css";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { EntityStatus } from "@/shared/types/enums";
import { cn } from "@/shared/utils/cn";

/** O serviço sugere sem acento, que é como ele busca; na tela vai com acento. */
const SUGGESTION_LABELS: Record<string, string> = {
  "salao de beleza": "salão de beleza",
  farmacia: "farmácia",
};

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
  const { navigateToBusiness } = useBusinessNavigation();
  const [activeFilter, setActiveFilter] = useState<SearchCategory>("all");
  const [sortOrder, setSortOrder] = useState<BuscaSortOrder>(
    "relevance",
  );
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
  // Filtro fora do escopo ativo (módulo pausado) não pode seguir buscando
  // uma categoria invisível: volta para "all".
  useEffect(() => {
    if (!filters.some((filter) => filter.id === activeFilter)) {
      setActiveFilter("all");
    }
  }, [activeFilter, filters]);
  const initialQuery = searchParams.get("q")?.trim() ?? "";
  const territoryResolution = useResolveTerritoryFromUrl();
  const routeResolvePending =
    Boolean(state && city) &&
    (territoryResolution.status === TERRITORY_RESOLVE_STATUS.IDLE ||
      territoryResolution.status === TERRITORY_RESOLVE_STATUS.LOADING);
  const moduleTerritory = useModuleTerritoryFilter({
    nearbyEnabled: false,
    routeResolved: territoryResolution.resolved,
    includeDescendants: true,
    enabled: !routeResolvePending,
  });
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
  const cityBase = buildPublicTerritoryBaseUrlFromInput(
    stateSlug,
    citySlug,
    territorySlug,
  );
  // A cidade de lançamento ainda não tem portal: sem território na URL, os
  // atalhos levam ao território que está no ar.
  const territoryBase =
    cityBase === LAUNCH_CITY_PATH ? LAUNCH_COMMUNITY_TERRITORY_PATH : cityBase;
  const territoryName = territorySlug
    ? moduleTerritory.displayLabel || titleCase(territorySlug)
    : moduleTerritory.displayLabel || titleCase(citySlug);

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
        imageUrl: resolveMediaAssetSource(professional.logo_url),
        actionLabel: "Ver profissional",
      };
    }

    const business = displayResults.businesses[0];
    if (business) {
      return {
        title: business.name,
        subtitle: business.neighborhood ?? territoryName,
        href: business.target_url ?? moduleUrls.business,
        imageUrl: resolveMediaAssetSource(business.logo_url),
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
      subject: string;
      surface?: ProductModuleKey;
    }> = [
      {
        label: "Comunidade",
        description: "Feed e grupos do território",
        href: moduleUrls.community,
        icon: Users,
        subject: "recomendacao",
        surface: "community",
      },
      {
        label: "Empresas",
        description: "Comércio de quem é daqui",
        href: moduleUrls.business,
        icon: Store,
        subject: "civic_report",
        surface: "business",
      },
      {
        label: "Serviços",
        description: "Profissionais e soluções",
        href: moduleUrls.services,
        icon: Wrench,
        subject: "pergunta",
        surface: "services",
      },
      {
        label: "Gastronomia",
        description: "Onde comer por perto",
        href: moduleUrls.gastronomy,
        icon: UtensilsCrossed,
        subject: "alerta",
        surface: "gastronomy",
      },
      {
        label: "Classificados",
        description: "Comprar, vender e circular",
        href: moduleUrls.classifieds,
        icon: Tag,
        subject: "desapego",
        surface: "classifieds",
      },
      {
        label: "Eventos",
        description: "O que vai acontecer",
        href: moduleUrls.events,
        icon: CalendarDays,
        subject: "evento",
        surface: "events",
      },
      {
        label: "Oportunidades",
        description: "Vagas disponíveis",
        href: moduleUrls.jobs,
        icon: BriefcaseBusiness,
        subject: "enquete",
        surface: "jobs",
      },
    ];
    return items.filter(
      (item) => !item.surface || isProductModuleEnabled(item.surface),
    );
  }, [moduleUrls]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextQuery = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    setQuery(nextQuery);
    setSearchParams(nextQuery ? { q: nextQuery } : {});
  };
  const content = (
    <div className="busca-page">
        <form className="busca-field" role="search" onSubmit={handleSearchSubmit}>
          <Search aria-hidden="true" />
          <input
            key={initialQuery}
            name="q"
            type="search"
            defaultValue={initialQuery}
            placeholder="O que você procura?"
            aria-label="O que você procura?"
            enterKeyHint="search"
          />
          <button type="submit">Buscar</button>
        </form>

        {query ? (
          <div className="busca-filters">
            <div id="search-filter-tabs" role="group" aria-label="Categorias da busca">
              {filters.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setActiveFilter(filter.id)}
                  aria-pressed={activeFilter === filter.id}
                >
                  {filter.label}
                </button>
              ))}
              {isProductModuleEnabled("education") ? (
                <Link to={moduleUrls.education}>Educação</Link>
              ) : null}
            </div>
            {displayResults.total > 1 ? (
            <label>
              <span className="sr-only">Ordenar resultados</span>
              <select
                value={sortOrder}
                onChange={(event) =>
                  setSortOrder(event.target.value as BuscaSortOrder)
                }
              >
                <option value="relevance">Mais relevantes</option>
                <option value="name">Ordem alfabética</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
            ) : null}
          </div>
        ) : null}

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
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-territory-brand px-5 font-semibold text-territory-on-brand hover:bg-territory-brand-strong"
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
                    className="mb-3 rounded-2xl bg-territory-raised px-4 py-3 text-territory-ink"
                  >
                    {failedBucketsNotice(failedBuckets) ??
                      "Parte da busca não respondeu. Estes resultados podem estar incompletos."}{" "}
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
                onBusinessClick={navigateToBusiness}
                onProfessionalClick={(professional) =>
                  navigate(
                    professional.target_url || professionalPublicRoutes.home(),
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
            className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] z-30 mx-auto inline-flex min-h-12 w-fit items-center gap-2 rounded-full bg-territory-brand px-5 font-semibold text-territory-on-brand shadow-territory-highlight hover:bg-territory-brand-strong xl:hidden"
          >
            <Map className="h-4 w-4" aria-hidden="true" />
            Ver no mapa
          </Link>
        ) : null}
    </div>
  );

  // Embutida no portal territorial, a página do portal já é dona da moldura e do head.
  if (embedded) return content;

  return (
    <>
      <SEO title="Busca" url={buildAppModulePath(APP_MODULE_SLUGS.search)} />
      <PublicModuleFrame view="search">{content}</PublicModuleFrame>
    </>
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
    subject: string;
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
          title="Ir direto"
        />
        <div className="busca-shortcuts">
          {collections.map(({ icon: Icon, ...collection }) => (
            <Link
              key={collection.label}
              to={collection.href}
              className="community-type"
              data-subject={collection.subject}
            >
              <span aria-hidden="true"><Icon /></span>
              <span>
                <strong>{collection.label}</strong>
                <small>{collection.description}</small>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="explore-suggestions-title">
        <TerritorySectionHeading
          id="explore-suggestions-title"
          title="Ideias de busca"
        />
        <div className="busca-ideas">
          {history.length > 0 ? (
            <SuggestionGroup
              title="Buscas recentes"
              items={history}
              onSelect={onSuggestionClick}
            />
          ) : null}
          <SuggestionGroup
            title={history.length > 0 ? "Sugestões" : null}
            items={suggestions}
            onSelect={onSuggestionClick}
            className={
              history.length > 0
                ? "mt-5"
                : undefined
            }
          />
        </div>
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
  title: string | null;
  items: string[];
  onSelect: (item: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      {title ? <h3>{title}</h3> : null}
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onSelect(item)}
            className="min-h-11 rounded-full bg-territory-raised px-4 text-territory-ink hover:text-territory-brand"
          >
            {SUGGESTION_LABELS[item] ?? item}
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
  onBusinessClick,
  onProfessionalClick,
  onDocumentClick,
}: {
  results: SearchResultsViewModel;
  query: string;
  territoryName: string;
  activeFilter: SearchCategory;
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
        <h2 className="text-xl font-semibold leading-tight tracking-[-0.015em] text-territory-ink">
          {resultHeading}
        </h2>
        <p className="mt-1 text-territory-muted">
          {results.truncatedBuckets.length > 0 ? "Mostrando " : ""}
          {results.total} {results.total === 1 ? "resultado" : "resultados"} em {territoryName}
        </p>
        {truncationNotice(results.truncatedBuckets) ? (
          <p
            role="note"
            className="mt-2 text-territory-muted"
          >
            {truncationNotice(results.truncatedBuckets)}
          </p>
        ) : null}
      </header>

      <div className="busca-results">
        {professionals.map((professional) => (
          <PlaceResultRow
            key={professional.id}
            place={{ ...professional, neighborhood: professional.neighborhood ?? professional.city }}
            categoryLabel={professional.category}
            tileCategory="servicos"
            onClick={() => onProfessionalClick(professional)}
          />
        ))}
        {businesses.map((business) => (
          <PlaceResultRow
            key={business.id}
            place={business}
            categoryLabel={business.category ? getBusinessCategoryLabel(business.category) : null}
            tileCategory={business.category}
            onClick={() => onBusinessClick(business)}
          />
        ))}
      </div>

      {documentSections.length > 0 ? (
        <div className="mt-8 space-y-8">
          {documentSections.map((section) => (
            <ResultSection
              key={section.type}
              title={section.title}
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
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section>
      <TerritorySectionHeading title={title} className="mb-3" />
      <TerritorySurface className="p-5 sm:p-6">
        {children}
      </TerritorySurface>
    </section>
  );
}

function PlaceResultRow({
  place,
  categoryLabel,
  tileCategory,
  onClick,
}: {
  place: Pick<BusinessSearchItem, "name" | "logo_url" | "neighborhood" | "description" | "rating">;
  categoryLabel?: string | null;
  tileCategory?: string | null;
  onClick: () => void;
}) {
  const details = [categoryLabel, place.neighborhood].filter(Boolean).join(", ");
  return (
    <button type="button" onClick={onClick}>
      <BusinessTile category={tileCategory} logoUrl={place.logo_url} />
      <span>
        <strong>{place.name}</strong>
        {details ? <small>{details}</small> : null}
        {place.description ? <small>{place.description}</small> : null}
      </span>
      {typeof place.rating === "number" && place.rating > 0 ? (
        <b><Star aria-hidden="true" /> {place.rating.toFixed(1).replace(".", ",")}</b>
      ) : null}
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
  { title: string }
> = {
  community: {
    title: "Comunidades",
  },
  classified: {
    title: "Classificados",
  },
  post: {
    title: "Atividade pública",
  },
  event: {
    title: "Eventos",
  },
  opportunity: {
    title: "Oportunidades",
  },
  coupon: {
    title: "Cupons",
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
