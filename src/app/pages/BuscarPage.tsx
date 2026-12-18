import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import { SEO } from "@/shared/components/seo/SEO";
import { getActiveAISearchIntentTypes } from "@/app/config/aiSearchIntentScope";
import { AISearchBox, AISearchResults, useAISearch } from "@/core/ai";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { useUserTerritory } from "@/core/location/hooks/useUserTerritory";
import {
  TERRITORY_RESOLVE_STATUS,
  useResolveTerritoryFromUrl,
} from "@/core/routing/hooks/useResolveTerritoryFromUrl";

export default function BuscarPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { state, city } = useParams<{ state?: string; city?: string }>();
  const territoryResolution = useResolveTerritoryFromUrl();
  const moduleTerritory = useModuleTerritoryFilter({
    nearbyEnabled: true,
    routeResolved: territoryResolution.resolved,
  });
  const userTerritory = useUserTerritory();
  const activeAISearchIntentTypes = useMemo(
    () => getActiveAISearchIntentTypes(),
    [],
  );
  const { result, loading, error, search } = useAISearch({
    allowedIntentTypes: activeAISearchIntentTypes,
  });
  const [searchError, setSearchError] = useState<string | null>(null);
  // Rótulo do território da última busca aplicada; sem busca, o atual.
  // Nunca sobrescrever com displayLabel depois: o resultado em tela
  // continua sendo do território aplicado (ex.: "meu bairro").
  const [appliedTerritoryLabel, setAppliedTerritoryLabel] = useState<string | null>(null);
  const lastAutoSearchKey = useRef<string | null>(null);

  const initialQuery = searchParams.get("q")?.trim() ?? "";
  const routeResolvePending =
    Boolean(state && city) &&
    (
      territoryResolution.status === TERRITORY_RESOLVE_STATUS.IDLE ||
      territoryResolution.status === TERRITORY_RESOLVE_STATUS.LOADING
    );

  const locationId =
    moduleTerritory.territoryFilter.scope === "location"
      ? moduleTerritory.territoryFilter.location_id
      : undefined;

  const handleSearch = useCallback((query: string) => {
    setSearchError(null);
    const normalized = query
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const wantsHomeDistrict = /\bmeu bairro\b/.test(normalized);
    const activeDistrict =
      moduleTerritory.location?.type === "district"
        ? moduleTerritory.location
        : null;
    const preferredDistrictId =
      userTerritory.homeDistrict?.id ?? activeDistrict?.id ?? null;
    const preferredDistrictLabel =
      userTerritory.homeDistrict?.name ?? activeDistrict?.name ?? null;

    if (wantsHomeDistrict && userTerritory.loading) {
      // homeDistrict null durante o carregamento ≠ sem residência:
      // afirmar falta de cadastro aqui prendia o erro mesmo após resolver.
      setSearchError(
        "Ainda estamos carregando seu bairro cadastrado. Tente novamente em instantes.",
      );
      return Promise.resolve();
    }

    if (wantsHomeDistrict && !userTerritory.homeDistrict?.id) {
      setSearchError(
        "Não foi possível identificar seu bairro cadastrado. Atualize sua residência para usar a busca por 'meu bairro'.",
      );
      return Promise.resolve();
    }

    const territoryFilter = wantsHomeDistrict && preferredDistrictId
      ? { scope: "location" as const, location_id: preferredDistrictId }
      : moduleTerritory.territoryFilter;

    const territoryLabel = wantsHomeDistrict && preferredDistrictLabel
      ? preferredDistrictLabel
      : moduleTerritory.displayLabel;
    setAppliedTerritoryLabel(territoryLabel);

    const explicitLocationId = territoryFilter.scope === "location"
      ? territoryFilter.location_id
      : locationId;

    return search(query, {
      locationId: explicitLocationId,
      territoryFilter,
      territoryLabel,
      coordinates: moduleTerritory.centerCoords,
    });
  }, [
    locationId,
    moduleTerritory.centerCoords,
    moduleTerritory.displayLabel,
    moduleTerritory.location,
    moduleTerritory.territoryFilter,
    search,
    userTerritory.homeDistrict,
    userTerritory.loading,
  ]);

  useEffect(() => {
    if (
      initialQuery.length < 2 ||
      routeResolvePending ||
      moduleTerritory.isLoading ||
      userTerritory.loading
    ) return;

    // A chave é o contexto efetivo da busca: bairro cadastrado e
    // coordenadas que resolvem depois precisam disparar nova busca,
    // senão o resultado fica preso ao contexto incompleto inicial.
    const coords = moduleTerritory.centerCoords;
    const searchKey = [
      initialQuery,
      moduleTerritory.displayLabel,
      moduleTerritory.resolvedLocationIds.join(","),
      userTerritory.homeDistrict?.id ?? "",
      coords ? `${coords.latitude.toFixed(3)},${coords.longitude.toFixed(3)}` : "",
    ].join("|");

    if (lastAutoSearchKey.current === searchKey) return;
    lastAutoSearchKey.current = searchKey;
    void handleSearch(initialQuery);
  }, [
    handleSearch,
    initialQuery,
    moduleTerritory.centerCoords,
    moduleTerritory.displayLabel,
    moduleTerritory.isLoading,
    moduleTerritory.resolvedLocationIds,
    routeResolvePending,
    userTerritory.homeDistrict,
    userTerritory.loading,
  ]);

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-territory-canvas px-4 py-10 text-territory-ink">
      <SEO
        title="Procurar no bairro"
        description="Escreva do seu jeito: pizza, mercado, farmácia, oficina ou empresa no seu bairro."
        url={location.pathname}
      />
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Procurar no bairro
          </h1>
          <p className="text-sm text-territory-muted">
            Escreva do seu jeito: pizza, mercado, farmácia, oficina ou empresa no meu bairro.
          </p>
          <p className="text-xs text-territory-muted/80">
            Procurando em: {appliedTerritoryLabel ?? moduleTerritory.displayLabel}
          </p>
        </header>

        <AISearchBox
          initialQuery={initialQuery}
          loading={loading}
          onSearch={handleSearch}
        />

        <AISearchResults result={result} loading={loading} error={searchError ?? error} />
      </div>
    </main>
  );
}
