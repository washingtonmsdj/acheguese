import { useCallback, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useNavigate } from "react-router-dom";
import { CircleUserRound, MapPin, Search, SlidersHorizontal, UserRoundPlus } from "lucide-react";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { useBusinessList } from "@/modules/business/hooks/useBusinessList";
import { useCanonicalBusinessFavorites } from "@/modules/business/hooks/useCanonicalBusinessFavorite";
import { AnalyticsService } from "@/core/analytics/AnalyticsService";
import { useBusinessUrls } from "@/modules/business/hooks/useBusinessUrls";
import { useFriendlyModuleUrls } from "@/core/routing/hooks/useFriendlyModuleUrls";
import { useTerritorialContextOptional } from "@/core/routing/components/TerritorialLayout";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { useTerritoryPolygon } from "@/core/maps/hooks/useTerritoryPolygon";
import { ModuleLocationDialog } from "@/core/location/components/ModuleLocationDialog";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { Input } from "@/shared/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { normalizeBusinessCategoryId } from "@/shared/taxonomy/businessCategories";
import { EmpresasLandingLayout } from "@/app/features/business-landing/pages/EmpresasLandingLayout";
import { TerritoryBusinessDirectory } from "@/app/features/business-landing/pages/TerritoryBusinessDirectory";
import {
  CATEGORIES,
  QUICK_FILTERS,
  applyBusinessFilterSet,
  buildBusinessHighlights,
  getBusinessUrl,
  getTerritoryName,
<<<<<<< ours
  matchesBusinessShowcaseSearch,
=======
  isOwnedByActiveProfile,
>>>>>>> theirs
  normalizeRealBusinessEntry,
  sortBusinesses,
} from "@/app/features/business-landing/utils";
import {
  EmpresasCategoriasSection,
  EmpresasFiltrosSection,
  EmpresasHeroSection,
  EmpresasListaSection,
  EmpresasRecomendacoesSection,
} from "@/app/features/business-landing/sections";
import type { Business, BusinessSortOption, HeroStat } from "@/app/features/business-landing/sections/types";
import { CategoryCard } from "@/app/features/business-landing/components/cards";
import { QuickFilterChip } from "@/app/features/business-landing/components/filters/QuickFilterChip";
import { withQueryParams } from "@/core/landing/utils/landingPresentation";
import { useToast } from "@/shared/hooks/use-toast";

interface EmpresasLandingPageProps {
  resolved?: ResolvedTerritory;
  activeMemberIds?: string[];
  embedded?: boolean;
}

function parseInitialSlugs(resolved: ResolvedTerritory | null | undefined) {
  const geoPath =
    resolved?.kind === "location"
      ? resolved.location.geographic_path
      : resolved?.kind === "group"
        ? resolved.group.members.at(0)?.geographic_path
        : null;

  if (!geoPath) return {};

  const [, stateSlug = null, citySlug = null, districtSlug = null] = geoPath.split("/").filter(Boolean);
  return { stateSlug, citySlug, districtSlug };
}

function LandingTopBar({
  locationLabel,
  searchQuery,
  onSearchChange,
  onOpenLocationDialog,
  onOpenFilters,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
}: {
  locationLabel: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenLocationDialog: () => void;
  onOpenFilters: () => void;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
}) {
  return (
    <section className="mx-auto w-full max-w-7xl px-4 pb-4 pt-3 sm:px-6">
      <div className="flex flex-col gap-3 lg:rounded-[26px] lg:border lg:border-territory-on-image/10 lg:bg-territory-image-overlay lg:px-5 lg:py-4">
        <div className="hidden lg:flex lg:items-center lg:gap-5">
          <Link to="/" className="flex items-center gap-3 text-territory-on-image">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-territory-action-on-image/14 text-territory-action-on-image">
              <MapPin className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[1.55rem] font-semibold leading-none">Achegue-se</span>
              <span className="block pt-1 text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-territory-action-on-image/78">
                Seu bairro, mais perto.
              </span>
            </span>
          </Link>

          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={onOpenLocationDialog}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border border-territory-on-image/10 bg-territory-on-image/[0.03] px-4 text-sm font-medium text-territory-on-image/82 transition-colors hover:border-territory-on-image/20 hover:bg-territory-on-image/[0.05]"
            >
              <MapPin className="h-4 w-4 text-territory-action-on-image" />
              {locationLabel}
            </button>

            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-territory-on-image/38" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Buscar empresa ou estabelecimento no bairro"
                aria-label="Buscar empresas no bairro"
                className="h-12 rounded-2xl border-territory-on-image/10 bg-territory-on-image/[0.03] pl-11 pr-16 text-territory-on-image placeholder:text-territory-on-image/36 focus-visible:ring-territory-action-on-image/30 focus-visible:ring-offset-0"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 rounded-lg border border-territory-on-image/10 bg-territory-image-overlay/20 px-2 py-1 text-[0.68rem] font-medium text-territory-on-image/42 sm:inline-flex">
                Ctrl + K
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to={secondaryHref}
              className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-territory-on-image/10 bg-territory-on-image/[0.03] px-4 text-sm font-semibold text-territory-on-image transition-colors hover:border-territory-on-image/20 hover:bg-territory-on-image/[0.05]"
            >
              {secondaryLabel}
            </Link>
            <Link
              to={primaryHref}
              className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-territory-action-on-image px-4 text-sm font-semibold text-territory-image-overlay transition-colors hover:bg-territory-action-on-image/90"
            >
              {primaryLabel}
            </Link>
          </div>
        </div>

        <div className="space-y-3 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <Link to="/" className="flex min-w-0 items-center gap-2 text-territory-on-image">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-territory-action-on-image/14 text-territory-action-on-image">
                <MapPin className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[1.3rem] font-semibold leading-none">Achegue-se</span>
                <span className="block pt-1 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-territory-action-on-image/72">
                  Seu bairro, mais perto.
                </span>
              </span>
            </Link>

            <div className="flex items-center gap-2">
              <Link
                to={secondaryHref}
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-territory-on-image/10 bg-territory-on-image/[0.03] text-territory-on-image/74 transition-colors hover:border-territory-on-image/20 hover:bg-territory-on-image/[0.05]"
                aria-label={secondaryLabel}
              >
                <CircleUserRound className="h-4.5 w-4.5" />
              </Link>
              <Link
                to={primaryHref}
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-territory-action-on-image text-territory-image-overlay transition-colors hover:bg-territory-action-on-image/90"
                aria-label={primaryLabel}
              >
                <UserRoundPlus className="h-4.5 w-4.5" />
              </Link>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenLocationDialog}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-territory-on-image/10 bg-territory-on-image/[0.03] px-4 text-sm font-medium text-territory-on-image/82 transition-colors hover:border-territory-on-image/20 hover:bg-territory-on-image/[0.05]"
          >
            <MapPin className="h-4 w-4 text-territory-action-on-image" />
            {locationLabel}
          </button>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-territory-on-image/38" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Buscar empresa no bairro"
                aria-label="Buscar empresas no bairro"
                className="h-11 rounded-2xl border-territory-on-image/10 bg-territory-on-image/[0.03] pl-11 pr-4 text-territory-on-image placeholder:text-territory-on-image/36 focus-visible:ring-territory-action-on-image/30 focus-visible:ring-offset-0"
              />
            </div>
            <button
              type="button"
              onClick={onOpenFilters}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-territory-on-image/10 bg-territory-on-image/[0.03] text-territory-on-image/78 transition-colors hover:border-territory-on-image/20 hover:bg-territory-on-image/[0.05]"
              aria-label="Abrir filtros e ordenacao"
            >
              <SlidersHorizontal className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function EmpresasLandingPage({
  resolved: resolvedProp,
  activeMemberIds: activeMemberIdsProp,
  embedded = false,
}: EmpresasLandingPageProps = {}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const { activeProfile } = useSessionContext();
  const territorialContext = useTerritorialContextOptional();

  const resolved = territorialContext?.resolved ?? resolvedProp;
  const activeMemberIds = territorialContext?.activeMemberIds ?? activeMemberIdsProp;
  const appUrls = useAppUrls(resolved);
  const moduleUrls = useFriendlyModuleUrls();
  const businessUrls = useBusinessUrls(resolved);
  const moduleTerritory = useModuleTerritoryFilter({
    routeResolved: resolved,
    activeMemberIds,
  });
  const territoryName = useMemo(
    () => (resolved ? getTerritoryName(resolved) : moduleTerritory.displayLabel),
    [moduleTerritory.displayLabel, resolved],
  );
  const initialSlugs = useMemo(() => parseInitialSlugs(resolved), [resolved]);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<BusinessSortOption>("relevance");
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const { polygons: territoryPolygons, isLoading: isLoadingBounds } = useTerritoryPolygon(resolved ?? null);

  const {
    businesses: realBusinesses,
    isLoading: isBusinessesLoading,
    isError: isBusinessesError,
    hasNextPage,
    isFetchingNextPage,
    loadMore,
  } = useBusinessList({
    searchQuery: searchQuery.trim() || undefined,
    category: activeCategory === "all" ? undefined : normalizeBusinessCategoryId(activeCategory),
    enabled: true,
    routeResolved: resolved,
    activeMemberIds,
    territoryFilter: moduleTerritory.territoryFilter,
  });

  const businessesToShow = useMemo(
    () => realBusinesses.map(normalizeRealBusinessEntry),
    [realBusinesses],
  );

  const favoriteCandidateIds = useMemo(
    () =>
      businessesToShow
        .map((business) => business.business_data_id)
        .filter((id): id is string => Boolean(id))
        .slice(0, 100),
    [businessesToShow],
  );
  const { favorites, toggleFavorite } =
    useCanonicalBusinessFavorites(favoriteCandidateIds);
  const savedBusinesses = useMemo(() => new Set(favorites), [favorites]);

  const categoryCards = useMemo(() => {
    const counts = new Map<string, number>();
    businessesToShow.forEach((business) => {
      const category = normalizeBusinessCategoryId(business.category);
      counts.set(category, (counts.get(category) ?? 0) + 1);
    });

    return CATEGORIES.map((category) => ({
      ...category,
      count: `${counts.get(normalizeBusinessCategoryId(category.slug)) ?? 0}${hasNextPage ? "+" : ""}`,
    }));
  }, [businessesToShow, hasNextPage]);

  const filteredBusinesses = useMemo(() => {
    let result = businessesToShow;

    if (searchQuery.trim()) {
      result = result.filter((business) =>
        matchesBusinessShowcaseSearch(business, searchQuery),
      );
    }

    if (activeCategory !== "all") {
      result = result.filter(
        (business) => normalizeBusinessCategoryId(business.category) === normalizeBusinessCategoryId(activeCategory),
      );
    }

    result = applyBusinessFilterSet(result, activeFilters);
    return sortBusinesses(result, sortBy);
  }, [activeCategory, activeFilters, businessesToShow, searchQuery, sortBy]);

  const highlights = useMemo(
    () => buildBusinessHighlights(filteredBusinesses),
    [filteredBusinesses],
  );

  const heroStats = useMemo<HeroStat[]>(() => {
    const verifiedCount = businessesToShow.filter((business) => business.is_verified).length;
    const recommendedCount = businessesToShow.reduce((sum, business) => sum + business.neighborRecs, 0);
    return [
      { label: "negocios", value: `${businessesToShow.length}${hasNextPage ? "+" : ""}` },
      { label: "verificados", value: `${verifiedCount}${hasNextPage ? "+" : ""}` },
      { label: "recomendacoes", value: `${recommendedCount}${hasNextPage ? "+" : ""}` },
    ];
  }, [businessesToShow, hasNextPage]);

  const buildBusinessUrl = useCallback(
    (business: Business) => getBusinessUrl(business, businessUrls.canonical),
    [businessUrls],
  );

  const openBusiness = useCallback(
    (business: Business) => {
      const url = buildBusinessUrl(business);
      if (!url) {
        // Empresa sem URL canônica provada: erro honesto, nunca a lista
        // fingindo ser o destino do card clicado.
        toast({
          title: "Não foi possível abrir a empresa",
          description: "A página desta empresa ainda não está disponível.",
          variant: "destructive",
        });
        return;
      }
      navigate(url);
    },
    [buildBusinessUrl, navigate, toast],
  );

  const handleToggleFilter = useCallback((filterId: string) => {
    setActiveFilters((current) =>
      current.includes(filterId)
        ? current.filter((item) => item !== filterId)
        : [...current, filterId],
    );
  }, []);

  const handleToggleSave = useCallback(
    (id: string, event: React.MouseEvent) => {
      event.stopPropagation();
      // Métrica de favorito só após o toggle confirmar; erro/sem login
      // (null) não registra evento, e o dono não conta na própria empresa
      // (mesma exclusão do detalhe, via profile_id da listagem).
      void (async () => {
        let nextIsFavorite: boolean | null;
        try {
          nextIsFavorite = await toggleFavorite(id);
        } catch {
          return;
        }
        if (nextIsFavorite === null) return;
        const business = businessesToShow.find(
          (entry) => entry.business_data_id === id,
        );
        if (business && isOwnedByActiveProfile(business, activeProfile?.id)) {
          return;
        }
        void AnalyticsService.trackFavorite(id, nextIsFavorite);
      })();
    },
    [activeProfile?.id, businessesToShow, toggleFavorite],
  );

  const createBusinessHref = useMemo(() => {
    const registrationPath = "/empresas/cadastrar";
    const territorySlug = resolved?.kind === "group"
      ? resolved.group.slug
      : resolved?.kind === "location"
        ? resolved.location.geographic_path.split("/").filter(Boolean).at(-1)
        : undefined;
    const target = resolved
      ? withQueryParams(registrationPath, { territory: territoryName, ...(territorySlug ? { territorySlug } : {}), ...(resolved.kind === "location" ? { locationId: resolved.location.id } : {}) })
      : registrationPath;
    return user ? target : withQueryParams(appUrls.auth.login, { redirect: target });
  }, [appUrls.auth.login, resolved, territoryName, user]);
  const nearbyHref = moduleUrls.nearby;
  const topPrimaryHref = createBusinessHref;
  const topPrimaryLabel = "Cadastrar empresa";
  const topSecondaryHref = user ? appUrls.profile.businesses : appUrls.auth.login;
  const topSecondaryLabel = user ? "Central" : "Entrar";
  const topLocationLabel = useMemo(() => {
    if (resolved) {
      return territoryName;
    }

    return `${territoryName}, ${TERRITORY_CONFIG.launch.state.toUpperCase()}`;
  }, [resolved, territoryName]);

  if (embedded) {
    return (
      <TerritoryBusinessDirectory
        territoryName={territoryName}
        resolvedTerritory={resolved}
        businesses={filteredBusinesses}
        categories={categoryCards}
        quickFilters={QUICK_FILTERS}
        activeCategory={activeCategory}
        activeFilters={activeFilters}
        searchQuery={searchQuery}
        sortBy={sortBy}
        savedBusinesses={savedBusinesses}
        isLoading={isBusinessesLoading}
        isError={isBusinessesError}
        hasMore={Boolean(hasNextPage)}
        isLoadingMore={isFetchingNextPage}
        onLoadMore={() => void loadMore()}
        createHref={createBusinessHref}
        mapHref={moduleUrls.map}
        nearbyHref={nearbyHref}
        onSearchChange={setSearchQuery}
        onSelectCategory={setActiveCategory}
        onToggleFilter={handleToggleFilter}
        onSortChange={setSortBy}
        onOpenBusiness={openBusiness}
        onToggleSave={handleToggleSave}
      />
    );
  }

  return (
    <EmpresasLandingLayout embedded={embedded}>
      {!resolved ? (
        <Helmet>
          <title>Empresas locais | Achegue-se</title>
          <meta
            name="description"
            content="Descubra empresas, lojas e negocios locais no Achegue-se. Encontre comercios por territorio, consulte informacoes uteis e explore Busca, Mapa e Perto de mim."
          />
        </Helmet>
      ) : null}

      {!embedded ? (
        <LandingTopBar
          locationLabel={topLocationLabel}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenLocationDialog={() => setLocationDialogOpen(true)}
          onOpenFilters={() => setMobileFiltersOpen(true)}
          primaryHref={topPrimaryHref}
          primaryLabel={topPrimaryLabel}
          secondaryHref={topSecondaryHref}
          secondaryLabel={topSecondaryLabel}
        />
      ) : null}

      <EmpresasHeroSection
        territoryName={territoryName}
        businesses={filteredBusinesses}
        territoryPolygons={territoryPolygons}
        resolved={resolved}
        isLoadingBounds={isLoadingBounds}
        stats={heroStats}
        primaryHref={createBusinessHref}
        primaryLabel="Cadastrar empresa"
        secondaryHref={nearbyHref}
        secondaryLabel="Perto de mim"
        mapHref={moduleUrls.map}
        onOpenLocationDialog={() => setLocationDialogOpen(true)}
        onOpenBusiness={openBusiness}
      />

      <EmpresasCategoriasSection
        categories={categoryCards}
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
      />

      <EmpresasFiltrosSection
        filters={QUICK_FILTERS}
        activeFilters={activeFilters}
        onToggleFilter={handleToggleFilter}
        resultCount={filteredBusinesses.length}
        resultCountIsPartial={Boolean(hasNextPage)}
        sortBy={sortBy}
        onSortChange={setSortBy}
      />

      <EmpresasRecomendacoesSection
        highlights={highlights}
        savedBusinesses={savedBusinesses}
        onToggleSave={handleToggleSave}
        onOpenBusiness={openBusiness}
      />

      <EmpresasListaSection
        businesses={filteredBusinesses}
        isLoading={isBusinessesLoading}
        isError={isBusinessesError}
        hasMore={Boolean(hasNextPage)}
        isLoadingMore={isFetchingNextPage}
        onLoadMore={() => void loadMore()}
        mapHref={moduleUrls.map}
        savedBusinesses={savedBusinesses}
        onToggleSave={handleToggleSave}
        onOpenBusiness={openBusiness}
      />

      <ModuleLocationDialog
        open={locationDialogOpen}
        onOpenChange={setLocationDialogOpen}
        moduleBasePath="/empresas"
        initialSlugs={initialSlugs}
        onApplyPath={(path) => navigate(path)}
      />

      <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[82vh] overflow-y-auto rounded-t-[28px] border-territory-on-image/10 bg-territory-image-overlay px-4 pb-8 pt-5 text-territory-on-image"
        >
          <SheetHeader className="text-left">
            <SheetTitle className="text-left text-xl text-territory-on-image">Filtros do bairro</SheetTitle>
            <SheetDescription className="text-left text-territory-on-image/52">
              Ajuste categorias, filtros rapidos e ordenacao da vitrine.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-territory-on-image/42">
              Categorias
            </p>
            <div className="overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="flex min-w-max gap-3">
                <CategoryCard
                  category={{
                    icon: CATEGORIES[0]?.icon ?? Search,
                    label: "Tudo",
                    count: `${businessesToShow.length}${hasNextPage ? "+" : ""}`,
                    iconColor: "text-territory-on-image/70",
                    bg: "bg-territory-image-overlay/20",
                    slug: "all",
                  }}
                  isActive={activeCategory === "all"}
                  onClick={() => setActiveCategory("all")}
                />
                {categoryCards.map((category) => (
                  <CategoryCard
                    key={`sheet-${category.slug}`}
                    category={category}
                    isActive={activeCategory === category.slug}
                    onClick={() => setActiveCategory(category.slug)}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-territory-on-image/42">
              Filtros rapidos
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_FILTERS.map((filter) => (
                <QuickFilterChip
                  key={`sheet-${filter.id}`}
                  filter={filter}
                  isActive={activeFilters.includes(filter.id)}
                  onClick={() => handleToggleFilter(filter.id)}
                />
              ))}
            </div>
          </div>

          <div className="mt-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-territory-on-image/42">
              Ordenacao
            </p>
            <div className="grid grid-cols-1 gap-2">
              {(
                [
                  ["relevance", "Mais uteis no bairro"],
                  ["recommendations", "Mais recomendadas"],
                  ["rating", "Melhor avaliadas"],
                  ["recent", "Mais recentes"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSortBy(value)}
                  className={[
                    "flex min-h-12 items-center justify-between rounded-2xl border px-4 text-sm font-medium transition-colors",
                    sortBy === value
                      ? "border-territory-action-on-image/35 bg-territory-action-on-image/12 text-territory-action-on-image"
                      : "border-territory-on-image/10 bg-territory-on-image/[0.03] text-territory-on-image/74 hover:border-territory-on-image/20 hover:bg-territory-on-image/[0.05]",
                  ].join(" ")}
                  aria-pressed={sortBy === value}
                >
                  <span>{label}</span>
                  <span className={sortBy === value ? "text-territory-action-on-image" : "text-territory-on-image/28"}>•</span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen(false)}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-territory-action-on-image px-4 text-sm font-semibold text-territory-image-overlay transition-colors hover:bg-territory-action-on-image/90"
          >
            Ver {filteredBusinesses.length}{hasNextPage ? "+" : ""} resultados
          </button>
        </SheetContent>
      </Sheet>
    </EmpresasLandingLayout>
  );
}
