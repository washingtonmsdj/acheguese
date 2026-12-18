/**
 * VagasPublicPage - Página pública de listagem de vagas (REFATORADA)
 * 
 * SSOT: Usa sections modulares e layout reutilizável
 * Sem gambiarras: Código limpo e organizado
 * 
 * Responsabilidades:
 * - Carregar dados via hooks
 * - Fazer guards (loading/error/not-found)
 * - Construir props específicas por section
 * - Renderizar layout + sections
 */

import { useCallback, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { Button } from "@/shared/components/ui/button";
import { MapPin } from "lucide-react";
import { ModuleLocationDialog } from "@/core/location/components/ModuleLocationDialog";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { useTerritoryLabels } from "@/core/location/hooks/useTerritoryLabels";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { useFriendlyModuleUrls } from "@/core/routing/hooks/useFriendlyModuleUrls";
import { jobPublicRoutes } from "@/core/work-opportunities/routes/jobPublicRoutes";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { VagasPublicLayout } from "./VagasPublicLayout";
import { VagasHeader } from "../components";
import {
  VagasHeroSection,
  VagasFiltrosSection,
  VagasListagemSection,
  VagasFooterSection,
} from "../sections";
import {
  useVagasPublic,
  useVagasUrgentes,
  useVagasDestaque,
  useBairrosComVagas,
} from "../hooks/useVagasPublic";
import { useVagaPublishPermission } from "../hooks/useVagaPublishPermission";
import {
  VagasLoading,
  VagasError,
} from "../components/VagasStates";

interface VagasPublicPageProps {
  resolved?: ResolvedTerritory;
  activeMemberIds?: string[];
}

export default function VagasPublicPage({ resolved, activeMemberIds }: VagasPublicPageProps = {}) {
  const navigate = useNavigate();
  const { state, city } = useParams<{ state?: string; city?: string }>();
  const routeState = state?.trim() || TERRITORY_CONFIG.launch.state;
  const routeCity = city?.trim() || TERRITORY_CONFIG.launch.city;
  const { user } = useAuth();
  const moduleUrls = useFriendlyModuleUrls();
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const { permission, isLoading: isLoadingPublishPermission } =
    useVagaPublishPermission();

  const moduleTerritory = useModuleTerritoryFilter({ routeResolved: resolved, activeMemberIds });
  const territoryLabels = useTerritoryLabels(moduleTerritory.location as never);
  const locationId = moduleTerritory.resolvedLocationIds[0] ?? "";
  const locationIds = moduleTerritory.resolvedLocationIds;
  const cityName = moduleTerritory.displayLabel || "sua cidade";
  const territoryBadgeLabel = useMemo(() => {
    const labels = territoryLabels as {
      districtName?: string;
      cityName?: string;
      district?: string;
      city?: string;
    };
    return (
      labels.districtName ??
      labels.cityName ??
      labels.district ??
      labels.city ??
      moduleTerritory.displayLabel
    );
  }, [moduleTerritory.displayLabel, territoryLabels]);

  const {
    vagas,
    total,
    hasMore,
    isLoading,
    isError,
    isFetchingNextPage,
    isFetchNextPageError,
    filters,
    updateFilter,
    clearFilters,
    hasActiveFilters,
    sort,
    setSort,
    fetchNextPage,
    refetch,
  } = useVagasPublic({
    locationId: locationId || "",
    locationIds,
    initialSort: "relevance",
  });

  const { data: vagasUrgentes = [], isError: isErrorUrgentes, refetch: refetchUrgentes } =
    useVagasUrgentes(locationId || "", 3);
  const { data: vagasDestaque = [], isError: isErrorDestaque, refetch: refetchDestaque } =
    useVagasDestaque(locationId || "", 4);
  const { data: bairros = [], isError: isErrorBairros, refetch: refetchBairros } =
    useBairrosComVagas(locationId || "", locationIds);

  const pageTitle = `Vagas de Emprego em ${cityName} | AcheGuese`;
  const pageDescription = isError
    ? `Consulte vagas de emprego publicadas em ${cityName} no Achegue-se.`
    : total > 0
      ? `Encontre vagas de emprego em ${cityName}. ${total} oportunidades de trabalho publicadas no Achegue-se.`
      : `No momento não há vagas publicadas em ${cityName}. Consulte novamente em breve.`;
  const moduleBasePath = jobPublicRoutes.listFromTerritoryPath(
    moduleUrls.base,
  );
  const publishPath = `${moduleBasePath}/publicar`;

  const handleVagaClick = useCallback(
    (slug: string) => {
      navigate(jobPublicRoutes.detailFromTerritoryPath(moduleUrls.base, slug));
    },
    [moduleUrls.base, navigate],
  );

  const handleOpenPublish = useCallback(() => {
    if (!user) {
      navigate("/login", { state: { redirectTo: publishPath } });
      return;
    }

    if (!permission.canPublish) {
      toast.error(permission.message);
      navigate(publishPath);
      return;
    }

    navigate(publishPath);
  }, [user, permission.canPublish, permission.message, navigate, publishPath]);

  if (moduleTerritory.isLoading) {
    return <VagasLoading />;
  }

  if (!locationId) {
    return <VagasError onRetry={() => window.location.reload()} />;
  }

  return (
    <>
      <VagasHeader
        searchQuery={filters.search || ""}
        onSearchChange={(value) => updateFilter("search", value)}
      />

      <VagasPublicLayout
        pageTitle={pageTitle}
        pageDescription={pageDescription}
        pageUrl={moduleBasePath}
      >
        <VagasHeroSection
          cityName={cityName}
          locationId={locationId}
          state={routeState}
          city={routeCity}
          navigate={navigate}
          total={total}
          user={user}
          permission={permission}
          isLoadingPermission={isLoadingPublishPermission}
          onOpenPublish={handleOpenPublish}
        />

        <VagasFooterSection
          cityName={cityName}
          locationId={locationId}
          state={routeState}
          city={routeCity}
          navigate={navigate}
          user={user}
          permission={permission}
          isLoadingPermission={isLoadingPublishPermission}
          onOpenPublish={handleOpenPublish}
        />

        <section className="container mx-auto px-4 pt-5 text-territory-ink">
          <div className="rounded-2xl border border-territory-brand/25 bg-territory-brand/5 p-4 md:p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-territory-brand">
                  Localização ativa
                </p>
                <p className="mt-1 truncate text-base font-semibold text-territory-ink md:text-lg">
                  {territoryBadgeLabel}
                </p>
                <p className="mt-1 text-sm text-territory-muted">
                  Este local define o recorte territorial das vagas exibidas.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised md:w-auto"
                onClick={() => setLocationDialogOpen(true)}
              >
                <MapPin className="mr-2 h-4 w-4" aria-hidden="true" />
                Alterar local
              </Button>
            </div>
          </div>
        </section>


        <VagasFiltrosSection
          cityName={cityName}
          locationId={locationId}
          state={routeState}
          city={routeCity}
          navigate={navigate}
          total={total}
          isLoading={isLoading}
          filters={filters as never}
          updateFilter={updateFilter}
          clearFilters={clearFilters}
          hasActiveFilters={hasActiveFilters}
          sort={sort}
          setSort={setSort}
          bairros={bairros}
          isErrorBairros={isErrorBairros}
          onRetryBairros={() => void refetchBairros()}
        />

        <VagasListagemSection
          cityName={cityName}
          locationId={locationId}
          state={routeState}
          city={routeCity}
          navigate={navigate}
          vagas={vagas as never}
          vagasUrgentes={vagasUrgentes as never}
          vagasDestaque={vagasDestaque as never}
          isErrorUrgentes={isErrorUrgentes}
          onRetryUrgentes={() => void refetchUrgentes()}
          isErrorDestaque={isErrorDestaque}
          onRetryDestaque={() => void refetchDestaque()}
          total={total}
          hasMore={hasMore}
          isLoading={isLoading}
          isError={isError}
          isFetchingNextPage={isFetchingNextPage}
          isFetchNextPageError={isFetchNextPageError}
          hasActiveFilters={hasActiveFilters}
          clearFilters={clearFilters}
          onRetry={refetch}
          fetchNextPage={fetchNextPage}
          onVagaClick={handleVagaClick}
        />

        <ModuleLocationDialog
          open={locationDialogOpen}
          onOpenChange={setLocationDialogOpen}
          moduleBasePath={moduleBasePath}
          onApplyPath={(path) => navigate(path)}
        />
      </VagasPublicLayout>
    </>
  );
}
