/**
 * GastronomyLandingPage
 *
 * Territory-aware gastronomy listing.
 * The active territorial selector and territorial route are the SSOT.
 * Runtime usa somente dados reais (Supabase/SSOT).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { moduleSeoRobots } from '@/core/routing/seo/territorialSeoPolicy';
import { buildPublicAbsoluteUrl } from '@/shared/config/publicAppOrigin';
import { generateBreadcrumbSchema } from '@/shared/utils/seo/jsonLd';
import { motion } from 'framer-motion';
import { MOTION_EXPRESSIVE_DURATION_S } from '@/shared/constants/motion';
import { MapPin, Search, Store, UtensilsCrossed } from 'lucide-react';
import { useModuleTerritoryFilter } from '@/core/location';
import { useAppUrls } from '@/core/routing/hooks';
import { useTerritorialContextOptional } from '@/core/routing/components/TerritorialLayout';
import { useSessionContext } from '@/core/session';
import { CanonicalHero } from '@/shared/components/hero/CanonicalHero';
import { Button } from '@/shared/components/ui/button';
import { PLATFORM_BRAND } from '@/shared/config/brand';
import { AdSense } from '@/shared/components/advertising';
import { GASTRONOMY_CUISINE_FILTERS } from '../constants';
import {
  GastronomyDeliveryDestinationPanel,
  GastronomyActivityFeed,
  GastronomyHeader,
} from '../components';
import {
  useDeliveryDestination,
  useGastronomyBusinessSort,
  useGastronomyFoodCatalog,
  useGastronomyList,
  type BusinessSortKey,
} from '../hooks';
import {
  useExhaustPagesForSort,
  useGastronomyFilters,
  usePagination,
  useBusinessSectionItems,
  useFoodSectionItems,
} from './landing/hooks';
import {
  AdvancedFiltersPanel,
  BusinessListSection,
  BusinessSections,
  DeliveryDestinationGate,
  FilterControls,
  FoodCatalogSections,
  ProximityAlert,
} from './landing/components';
import type { DisplayLayout } from './landing/types';
import { resolveSortOnSearchChange } from './landing/hooks/searchSortPolicy';
import { INSECURE_CONTEXT_DESTINATION_MESSAGE } from './landing/constants';
const fadeIn = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: MOTION_EXPRESSIVE_DURATION_S.soft } },
};

export default function GastronomyLandingPage() {
  const navigate = useNavigate();
  const territorialContext = useTerritorialContextOptional();
  const resolved = territorialContext?.resolved ?? null;
  const activeMemberIds = territorialContext?.activeMemberIds;
  const appUrls = useAppUrls(resolved);
  const { user } = useSessionContext();
  const moduleTerritory = useModuleTerritoryFilter({ routeResolved: resolved, activeMemberIds });
  const territoryFilter = moduleTerritory.territoryFilter;
  // Estado local
  const [displayLayout, setDisplayLayout] = useState<DisplayLayout>('grid');
  const [sortBy, setSortBy] = useState<BusinessSortKey>('relevance');
  const userChoseSortRef = useRef(false);
  const previousSearchQueryRef = useRef('');
  // Delivery destination management
  const deliveryDestinationManager = useDeliveryDestination({
    userId: user?.id,
    resolved,
    autoRequestLocation: true,
  });
  const {
    deliveryDestination,
    showDestinationEditor,
    destinationAddressQuery,
    destinationErrorMessage,
    isResolvingDestinationAddress,
    isLocatingUser,
    locationPermissionState,
    canUseGeolocation,
    distanceReferenceCoords,
    destinationSourceLabel,
    savedResidenceLabel,
    hasSavedResidence,
    isSavedResidenceError,
    isSavedResidenceLoading,
    refetchSavedResidence,
    setShowDestinationEditor,
    setDestinationAddressQuery,
    handleActivateLocation,
    handleSubmitAddressDestination,
    handleUseSavedResidence,
  } = deliveryDestinationManager;
  // Filters management
  const filtersManager = useGastronomyFilters();
  const {
    filters,
    searchQuery,
    searchInputValue,
    showAdvancedFilters,
    hasActiveFilters,
    hasCuisineFilter,
    activeCuisineLabel,
    setShowAdvancedFilters,
    setSearchQuery,
    handleCuisineFilter,
    handlePriceFilter,
    handleOpenNowFilter,
    clearFilters,
  } = filtersManager;
  // Territory info
  const territoryName =
    resolved?.kind === 'location'
      ? resolved.location.name
      : resolved?.kind === 'group'
        ? resolved.group.name
        : moduleTerritory.displayLabel;
  const hasDeliveryContext = Boolean(deliveryDestination);
  const shouldShowDestinationGate = !hasDeliveryContext;
  const canShowCatalog = territoryFilter.scope !== 'none';
  const shouldLoadCatalog = canShowCatalog;
  // Active filters for queries
  const activeFilters = useMemo(
    () => ({
      ...filters,
      search: searchQuery || undefined,
      territoryFilter,
    }),
    [filters, searchQuery, territoryFilter],
  );
  // Data fetching
  const {
    data: businessesData,
    isLoading: businessesLoading,
    isError: businessesError,
    refetch: refetchBusinesses,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useGastronomyList(activeFilters, {
    enabled: shouldLoadCatalog,
  });
  const {
    data: foodCatalog = [],
    isError: foodCatalogError,
    refetch: refetchFoodCatalog,
  } = useGastronomyFoodCatalog(
    {
      territoryFilter,
      searchQuery: searchQuery || undefined,
      cuisineType: filters.cuisine_type,
      priceRange: filters.price_range,
      deliveryEnabled: filters.delivery_enabled,
      isOpenNow: filters.is_open_now,
    },
    {
      enabled: shouldLoadCatalog,
    },
  );
  const loadedBusinesses = useMemo(
    () => businessesData?.pages.flatMap((page) => page.businesses) || [],
    [businessesData],
  );
  const effectiveBusinesses = loadedBusinesses;
  const effectiveFoodCatalog = foodCatalog;
  // Sorting and proximity calculation (unified hook)
  const {
    sortedBusinesses,
    businessDistanceMap,
    nearestDistance,
    hasDistanceData,
  } = useGastronomyBusinessSort({
    businesses: effectiveBusinesses,
    sortBy,
    distanceReferenceCoords,
  });
  const nearestDistanceLabel = nearestDistance
    ? `${(nearestDistance / 1000).toFixed(1)} km`
    : null;
  // Pagination
  const paginationManager = usePagination({
    totalItems: sortedBusinesses.length,
    hasNextPage: Boolean(hasNextPage),
    fetchNextPage,
    resetTriggers: [searchQuery, filters.cuisine_type, filters.price_range, filters.is_open_now],
  });
  const { visibleCount, canLoadMore, handleLoadMore } = paginationManager;
  // Ordenacao no cliente (tudo exceto relevancia, ordem do servidor)
  // precisa do conjunto inteiro, nao so das paginas ja carregadas.
  useExhaustPagesForSort({
    sortBy,
    hasNextPage: Boolean(hasNextPage),
    isFetchingNextPage,
    fetchNextPage,
  });
  const displayedBusinesses = sortedBusinesses.slice(0, visibleCount);
  // Section items
  const foodSectionItems = useFoodSectionItems({ foodCatalog: effectiveFoodCatalog });
  const businessSectionItems = useBusinessSectionItems({
    businesses: effectiveBusinesses,
    distanceMap: businessDistanceMap,
  });
  // Computed values
  const sectionScopeLabel = hasCuisineFilter
    ? `na categoria ${activeCuisineLabel}`
    : `em ${territoryName}`;
  // Na busca, as secoes de pratos sao o resultado do termo (o catalogo
  // ja vem filtrado pelo prato); esconde-las deixava so a lista de
  // lojas por nome. Com filtro de preco/categoria o catalogo respeita
  // os mesmos filtros da listagem.
  const shouldShowFoodSections =
    effectiveFoodCatalog.length > 0 &&
    (!hasActiveFilters || hasCuisineFilter || Boolean(searchQuery));
  const shouldShowBusinessSections =
    effectiveBusinesses.length > 0 && (!hasActiveFilters || hasCuisineFilter);
  const allStoresSubtitle = hasCuisineFilter
    ? `Exibindo restaurantes da categoria ${activeCuisineLabel}`
    : hasActiveFilters
      ? 'Exibindo restaurantes com filtros ativos'
      : `Catálogo completo de restaurantes em ${territoryName}`;
  const destinationGateMessage = !canUseGeolocation
    ? INSECURE_CONTEXT_DESTINATION_MESSAGE
    : isLocatingUser
      ? 'Validando sua localização para calcular distâncias e tempo de entrega com precisão.'
      : locationPermissionState === 'denied'
        ? 'Localização bloqueada no navegador. Informe um endereço válido para calcular entrega, distância e tempo com mais precisão.'
        : 'Informe um endereço completo ou use sua localização atual para calcular entrega, distância e tempo com mais precisão.';
  const proximityFallbackMessage = distanceReferenceCoords
    ? `Ainda estamos mapeando os restaurantes desta seleção. Em breve você verá os mais próximos do seu endereço.`
    : !canUseGeolocation
      ? INSECURE_CONTEXT_DESTINATION_MESSAGE
      : locationPermissionState === 'denied'
        ? 'Localização bloqueada no navegador. Informe um endereço para calcular proximidade real.'
        : 'Defina um destino de entrega para ordenar por distância real.';
  const isProximitySortActive = sortBy === 'nearest';
  const isLoading = businessesLoading && sortedBusinesses.length === 0;
  // Handlers
  const handleGoToLogin = useCallback(() => {
    navigate(appUrls.auth.login, {
      state: {
        redirectTo: window.location.pathname + window.location.search,
      },
    });
  }, [appUrls.auth.login, navigate]);
  const handleSortChange = useCallback((value: string) => {
    userChoseSortRef.current = true;
    setSortBy(value as BusinessSortKey);
  }, []);
  // Sugestao automatica de "mais proximo" apenas ao iniciar a busca e
  // sem sobrescrever escolha explicita (ver searchSortPolicy).
  useEffect(() => {
    const previousSearchQuery = previousSearchQueryRef.current;
    previousSearchQueryRef.current = searchQuery;
    setSortBy((current) =>
      resolveSortOnSearchChange({
        previousSearchQuery,
        nextSearchQuery: searchQuery,
        currentSort: current,
        userChoseSort: userChoseSortRef.current,
      }),
    );
  }, [searchQuery]);
  return (
    <>
      <Helmet>
        <title>Gastronomia em {territoryName} | {PLATFORM_BRAND.name}</title>
        <meta
          name="description"
          content={`Descubra restaurantes e cardápios de gastronomia em ${territoryName}.`}
        />
        <meta name="robots" content={moduleSeoRobots('gastronomy')} />
        {/* Onda SEO 17: BreadcrumbList da lista — so indexavel (mesmo
            gate do robots); sem canonical, que segue do layout. */}
        {moduleSeoRobots('gastronomy').startsWith('index') ? (
          <script type="application/ld+json">
            {JSON.stringify(
              generateBreadcrumbSchema([
                { name: 'Início', url: buildPublicAbsoluteUrl('/') },
                {
                  name: 'Gastronomia',
                  url: buildPublicAbsoluteUrl(window.location.pathname),
                },
              ]),
            ).replace(/</g, "\\u003c")}
          </script>
        ) : null}
        <meta property="og:type" content="website" />
        <meta property="og:title" content={`Gastronomia em ${territoryName} | ${PLATFORM_BRAND.name}`} />
        <meta
          property="og:description"
          content={`Descubra restaurantes e cardápios de gastronomia em ${territoryName}.`}
        />
        <meta property="og:image" content={buildPublicAbsoluteUrl('/og-image.png')} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`Gastronomia em ${territoryName} | ${PLATFORM_BRAND.name}`} />
        <meta name="twitter:image" content={buildPublicAbsoluteUrl('/og-image.png')} />
      </Helmet>
      <div
        className="min-h-screen bg-background"
        data-module-presentation="standalone"
      >
        <GastronomyHeader
          searchQuery={searchInputValue}
          onSearchChange={setSearchQuery}
        />
        <section className="w-full bg-card/50 border-b border-border py-4">
          <div className="w-full overflow-x-auto scrollbar-hide">
            <div className="flex justify-center gap-3 pb-1 px-4 min-w-max mx-auto">
              {GASTRONOMY_CUISINE_FILTERS.map((cat, i) => {
                const Icon = cat.icon;
                const isActive = filters.cuisine_type === cat.cuisineFilter;
                return (
                  <motion.button
                    key={cat.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.03 * i }}
                    whileHover={{ scale: 1.08, y: -4 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => handleCuisineFilter(isActive ? '' : cat.cuisineFilter)}
                    className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border bg-card/80 backdrop-blur-sm transition-colors duration-200 group shrink-0 min-w-[60px] ${cat.bg} ${isActive ? 'ring-2 ring-primary/40' : ''}`}
                  >
                    <motion.div whileHover={{ rotate: [0, -10, 10, 0] }} transition={{ duration: MOTION_EXPRESSIVE_DURATION_S.standard }}>
                      <span className={cat.iconColor}>
                        <Icon />
                      </span>
                    </motion.div>
                    <span className="text-[10px] font-semibold text-foreground leading-tight text-center whitespace-nowrap">
                      {cat.label}
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        </section>

        <CanonicalHero
          moduleName="Gastronomia"
          moduleIcon={UtensilsCrossed}
          territoryName={territoryName}
          title="Descubra Sabores"
          titleHighlight="Perto de Você"
          subtitle={`Restaurantes e cardápios em ${territoryName}. Defina um destino para calcular entrega e distância com mais precisão.`}
          search={{
            value: searchInputValue,
            onChange: setSearchQuery,
            placeholder: `Buscar em ${territoryName}: pizza, açaí, hambúrguer...`,
          }}
          primaryCTA={{
            label: 'Buscar',
            icon: Search,
            onClick: () => undefined,
          }}
          secondaryCTA={{
            label: 'Definir destino',
            icon: MapPin,
            onClick: () => setShowDestinationEditor(true),
            variant: 'outline',
          }}
          backgroundImage={undefined}
          density="banner"
        />

        <section className="container mx-auto px-4 pt-4">
          <div className="mb-6 w-full rounded-xl">
            <div className="overflow-hidden rounded-xl max-h-[90px] min-h-[50px]">
              <AdSense
                slot="7618818955"
                format="horizontal"
                responsive={true}
              />
            </div>
          </div>
        </section>
        {shouldShowDestinationGate && (
          <DeliveryDestinationGate
            message={destinationGateMessage}
            canUseGeolocation={canUseGeolocation}
            isLocatingUser={isLocatingUser}
            locationPermissionState={locationPermissionState}
            onActivateLocation={handleActivateLocation}
          />
        )}
        {canShowCatalog && (
          <>
            {hasDeliveryContext ? (
              <section className="container mx-auto px-4 pt-4">
                <motion.div
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true }}
                  variants={fadeIn}
                  className="mb-4"
                >
                  <GastronomyDeliveryDestinationPanel
                    destinationLabel={deliveryDestination?.label ?? null}
                    destinationSourceLabel={destinationSourceLabel}
                    isEditing={showDestinationEditor}
                    addressQuery={destinationAddressQuery}
                    isResolvingAddress={isResolvingDestinationAddress}
                    isLocatingUser={isLocatingUser}
                    hasSavedAddressOption={hasSavedResidence}
                    savedAddressLabel={savedResidenceLabel}
                    isSavedAddressError={isSavedResidenceError}
                    isSavedAddressLoading={isSavedResidenceLoading}
                    onRetrySavedAddress={() => void refetchSavedResidence()}
                    isAuthenticated={Boolean(user)}
                    errorMessage={destinationErrorMessage}
                    onAddressQueryChange={setDestinationAddressQuery}
                    onSubmitAddress={handleSubmitAddressDestination}
                    onUseCurrentLocation={handleActivateLocation}
                    onUseSavedAddress={handleUseSavedResidence}
                    onOpenEditor={() => setShowDestinationEditor(true)}
                    onCloseEditor={() => setShowDestinationEditor(false)}
                    onGoToLogin={handleGoToLogin}
                  />
                </motion.div>
              </section>
            ) : null}
            <GastronomyActivityFeed
              territoryFilter={territoryFilter}
              limit={5}
            />
            {shouldShowBusinessSections && (
              <BusinessSections
                sectionItems={businessSectionItems}
                distanceMap={businessDistanceMap}
                sectionScopeLabel={sectionScopeLabel}
                hasDistanceReference={Boolean(distanceReferenceCoords)}
                canUseGeolocation={canUseGeolocation}
                locationPermissionState={locationPermissionState}
                isLocatingUser={isLocatingUser}
                onActivateLocation={handleActivateLocation}
              />
            )}
            {foodCatalogError && (
              <section className="container mx-auto px-4 pt-4">
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3"
                >
                  <p className="text-sm text-foreground">
                    Não foi possível carregar os pratos em destaque agora.
                  </p>
                  <Button
                    onClick={() => void refetchFoodCatalog()}
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                  >
                    Tentar novamente
                  </Button>
                </div>
              </section>
            )}
            {shouldShowFoodSections && (
              <FoodCatalogSections
                sectionItems={foodSectionItems}
                sectionScopeLabel={sectionScopeLabel}
              />
            )}
            <section className="container mx-auto px-4 py-6">
              <FilterControls
                sortBy={sortBy}
                displayLayout={displayLayout}
                hasActiveFilters={hasActiveFilters}
                filtersExpanded={showAdvancedFilters}
                isOpenNow={Boolean(filters.is_open_now)}
                onSortChange={handleSortChange}
                onLayoutChange={setDisplayLayout}
                onToggleOpenNow={handleOpenNowFilter}
                onToggleFilters={() => setShowAdvancedFilters((current) => !current)}
                onClearFilters={clearFilters}
              />
              {isProximitySortActive && (
                <div className="mt-3">
                  <ProximityAlert
                    hasDistanceData={hasDistanceData}
                    nearestDistanceLabel={nearestDistanceLabel}
                    fallbackMessage={proximityFallbackMessage}
                    canUseGeolocation={canUseGeolocation}
                    locationPermissionState={locationPermissionState}
                    isLocatingUser={isLocatingUser}
                    hasDistanceReference={Boolean(distanceReferenceCoords)}
                    onActivateLocation={handleActivateLocation}
                  />
                </div>
              )}
              {showAdvancedFilters && (
                <AdvancedFiltersPanel
                  priceRange={filters.price_range}
                  onPriceChange={handlePriceFilter}
                />
              )}
              {foodCatalogError && !businessesError && (
                <div
                  role="alert"
                  className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
                >
                  <span>
                    Nao foi possivel carregar os pratos agora; os restaurantes
                    abaixo seguem disponiveis.
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onClick={() => void refetchFoodCatalog()}
                  >
                    Tentar novamente
                  </Button>
                </div>
              )}
              <BusinessListSection
                businesses={displayedBusinesses}
                displayLayout={displayLayout}
                distanceMap={businessDistanceMap}
                totalCount={sortedBusinesses.length}
                subtitle={allStoresSubtitle}
                isLoading={isLoading}
                isError={businessesError}
                onRetry={() => {
                  void refetchBusinesses();
                  if (foodCatalogError) void refetchFoodCatalog();
                }}
                canLoadMore={canLoadMore}
                isFetchingMore={isFetchingNextPage}
                hasActiveFilters={hasActiveFilters}
                searchQuery={searchQuery}
                cuisineType={filters.cuisine_type}
                onLoadMore={handleLoadMore}
                onClearFilters={clearFilters}
                onRemoveSearchQuery={() => setSearchQuery('')}
                onRemoveCuisineFilter={() =>
                  filtersManager.setFilters((current) => ({
                    ...current,
                    cuisine_type: undefined,
                  }))
                }
                hasMore={Boolean(hasNextPage)}
                priceRange={filters.price_range}
                isOpenNow={Boolean(filters.is_open_now)}
                onRemovePriceFilter={() => handlePriceFilter('todos')}
                onRemoveOpenNowFilter={handleOpenNowFilter}
              />
            </section>
            <section className="border-t border-border/50">
              <div className="container mx-auto px-4 py-12">
                <motion.div
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true }}
                  variants={fadeIn}
                  className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-accent/5 p-8 text-center md:p-12"
                >
                  <div className="mb-4 inline-block rounded-full bg-primary/10 p-3">
                    <UtensilsCrossed className="h-8 w-8 text-primary" />
                  </div>
                  <h2 className="mb-3 text-2xl font-bold text-foreground md:text-3xl">
                    Tem um restaurante?
                  </h2>
                  <p className="mx-auto mb-6 max-w-lg text-muted-foreground">
                    Publique seu cardápio operacional e integre pedido, preparo e entrega ao SSOT
                    do produto.
                  </p>
                  <div className="flex flex-col justify-center gap-3 sm:flex-row">
                    <Button asChild size="lg" className="rounded-full px-8 font-semibold">
                      <Link to="/empresas/cadastrar">Cadastrar Restaurante</Link>
                    </Button>
                    <Button asChild variant="outline" size="lg" className="rounded-full px-8">
                      <Link to="/sobre">Saiba Mais</Link>
                    </Button>
                  </div>
                </motion.div>
              </div>
            </section>
          </>
        )}
      </div>
    </>
  );
}
