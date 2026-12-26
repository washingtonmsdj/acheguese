import { useCallback, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { useBusinessList } from "@/core/business/hooks/useBusinessList";
import { useCanonicalBusinessFavorites } from "@/modules/business/hooks/useCanonicalBusinessFavorite";
import { useBusinessUrls } from "@/core/business/hooks/useBusinessUrls";
import { useFriendlyModuleUrls } from "@/core/routing/hooks/useFriendlyModuleUrls";
import { useTerritorialContextOptional } from "@/core/routing/components/TerritorialLayout";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { useLaunchTerritory } from "@/core/routing/hooks/useLaunchTerritory";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { normalizeBusinessCategoryId } from "@/shared/taxonomy/businessCategories";
import { areaPath } from "@/app/pages/nordeste/areas";
import { PublicModuleFrame } from "@/app/components/territorial";
import { TerritoryBusinessDirectory } from "@/app/features/business-landing/pages/TerritoryBusinessDirectory";
import {
  CATEGORIES,
  QUICK_FILTERS,
  applyBusinessFilterSet,
  formatLandingCount,
  getBusinessUrl,
  getTerritoryName,
  isLandingCountProven,
  matchesBusinessLandingSearch,
  normalizeRealBusinessEntry,
  sortBusinesses,
} from "@/app/features/business-landing/utils";
import type { Business, BusinessSortOption } from "@/app/features/business-landing/sections/types";
import { withQueryParams } from "@/core/landing/utils/landingPresentation";
import { useToast } from "@/shared/hooks/use-toast";

interface EmpresasLandingPageProps {
  resolved?: ResolvedTerritory;
  activeMemberIds?: string[];
  embedded?: boolean;
}

export default function EmpresasLandingPage({
  resolved: resolvedProp,
  activeMemberIds: activeMemberIdsProp,
  embedded = false,
}: EmpresasLandingPageProps = {}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const territorialContext = useTerritorialContextOptional();

  const routeResolved = territorialContext?.resolved ?? resolvedProp;
  const launchTerritory = useLaunchTerritory({
    enabled: !embedded && !routeResolved,
  });
  const resolved = routeResolved ?? launchTerritory.resolved;
  const activeMemberIds = territorialContext?.activeMemberIds ?? activeMemberIdsProp;
  const appUrls = useAppUrls(resolved);
  const moduleUrls = useFriendlyModuleUrls();
  const businessUrls = useBusinessUrls(resolved);
  const moduleTerritory = useModuleTerritoryFilter({
    routeResolved: resolved,
    activeMemberIds,
    nearbyEnabled: false,
    enabled: !launchTerritory.isLoading,
  });
  const territoryName = useMemo(
    () => (resolved ? getTerritoryName(resolved) : moduleTerritory.displayLabel),
    [moduleTerritory.displayLabel, resolved],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<BusinessSortOption>("relevance");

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
    enabled: !launchTerritory.isLoading,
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
        .filter((id): id is string => Boolean(id)),
    [businessesToShow],
  );
  const { isFavorite, toggleFavorite } =
    useCanonicalBusinessFavorites(favoriteCandidateIds);
  // Tri-estado do hook: desconhecido (loading/erro/fora da leitura) não vira "não salvo".
  const savedStateFor = useCallback(
    (businessDataId: string | undefined) => isFavorite(businessDataId),
    [isFavorite],
  );

  // Contagens só são totais com a lista completa e sem filtro de servidor;
  // página parcial/busca/categoria/erro exibem desconhecido, nunca zero.
  const countsProven = isLandingCountProven({
    isLoading: isBusinessesLoading,
    isError: isBusinessesError,
    isTerritoryLoading: moduleTerritory.isLoading,
    // undefined = leitura ainda não provou o fim: desconhecido, não total.
    hasNextPage: hasNextPage ?? true,
    searchQuery,
    activeCategory,
  });

  const categoryCards = useMemo(() => {
    const counts = new Map<string, number>();
    businessesToShow.forEach((business) => {
      const category = normalizeBusinessCategoryId(business.category);
      counts.set(category, (counts.get(category) ?? 0) + 1);
    });

    return CATEGORIES.map((category) => ({
      ...category,
      count: formatLandingCount(
        counts.get(normalizeBusinessCategoryId(category.slug)) ?? 0,
        countsProven,
      ),
    }));
  }, [businessesToShow, countsProven]);

  const filteredBusinesses = useMemo(() => {
    let result = businessesToShow;

    if (searchQuery.trim()) {
      result = result.filter((business) =>
        matchesBusinessLandingSearch(business, searchQuery),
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
      void toggleFavorite(id);
    },
    [toggleFavorite],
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

  const directory = (
    <TerritoryBusinessDirectory
      businesses={filteredBusinesses}
      categories={categoryCards}
      quickFilters={QUICK_FILTERS}
      activeCategory={activeCategory}
      activeFilters={activeFilters}
      searchQuery={searchQuery}
      sortBy={sortBy}
      savedStateFor={savedStateFor}
      hasNextPage={hasNextPage}
      isLoadingMore={isFetchingNextPage}
      onLoadMore={() => void loadMore()}
      // Enquanto o território não resolve, a consulta fica parada: isso é
      // "procurando", nunca "0 empresas".
      isLoading={
        isBusinessesLoading ||
        launchTerritory.isLoading ||
        moduleTerritory.isLoading
      }
      // Bairro que não carregou é falha, não "nenhuma empresa".
      isError={
        isBusinessesError || launchTerritory.isError || Boolean(moduleTerritory.error)
      }
      createHref={createBusinessHref}
      guideHref={areaPath("comercio", { q: searchQuery.trim() || undefined })}
      mapHref={moduleUrls.map}
      onSearchChange={setSearchQuery}
      onSelectCategory={setActiveCategory}
      onToggleFilter={handleToggleFilter}
      onSortChange={setSortBy}
      onOpenBusiness={openBusiness}
      onToggleSave={handleToggleSave}
    />
  );

  if (embedded) return directory;

  return (
    <>
      {!routeResolved ? (
        <Helmet>
          <title>Empresas locais | Achegue-se</title>
          <meta
            name="description"
            content="Descubra empresas, lojas e negócios locais no Achegue-se. Encontre comércios por território, consulte informações úteis e explore Busca, Mapa e Perto de mim."
          />
        </Helmet>
      ) : null}
      <PublicModuleFrame view="business">{directory}</PublicModuleFrame>
    </>
  );
}
