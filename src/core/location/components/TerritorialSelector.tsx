import { useEffect, useMemo, useRef, useState } from "react";
import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import { useLocationCascade } from "@/core/location/hooks/useLocationCascade";
import { getStateByNameOrCode } from "@/core/location/data/brazilianStates";
import { LocationType } from "@/core/location/types";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Loader2 } from "lucide-react";
import { logger } from "@/shared/utils/logger";

const normalizeValue = (value: string | null | undefined): string =>
  (value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

const tokenizeValue = (value: string | null | undefined): string[] =>
  normalizeValue(value)
    .split(/[\s,./-]+/)
    .filter(Boolean);

const isSelectableLocalityType = (type: string): boolean =>
  type === LocationType.NEIGHBORHOOD || type === LocationType.DISTRICT;

interface SelectedLocationData {
  stateId: string;
  cityId: string;
  neighborhoodId: string;
  stateName: string;
  cityName: string;
  neighborhoodName: string;
}

interface TerritorialSelectorProps {
  initialLocationId?: string | null;
  onLocationChange: (
    locationId: string | null,
    locationData: SelectedLocationData | null,
  ) => void;
  allowCityOnly?: boolean;
  labels?: {
    state?: string;
    city?: string;
    neighborhood?: string;
  };
  cityOnly?: boolean;
  progressiveReveal?: boolean;
  preferredStateName?: string | null;
  preferredCityName?: string | null;
  preferredNeighborhoodName?: string | null;
}

function CascadeError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <p role="alert" className="mt-1 text-sm text-destructive">
      {message}{" "}
      <button type="button" className="underline" onClick={onRetry}>
        Tentar novamente
      </button>
    </p>
  );
}

export function TerritorialSelector({
  initialLocationId,
  onLocationChange,
  allowCityOnly = false,
  labels = {},
  cityOnly = false,
  progressiveReveal = false,
  preferredStateName = null,
  preferredCityName = null,
  preferredNeighborhoodName = null,
}: TerritorialSelectorProps) {
  const [selectedStateId, setSelectedStateId] = useState<string | null>(null);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [selectedNeighborhoodId, setSelectedNeighborhoodId] = useState<
    string | null
  >(null);
  // Já nasce resolvendo quando há bairro inicial: senão o primeiro aviso ao pai
  // seria "sem bairro" e apagaria a escolha antes de ela ser carregada.
  const [isResolvingLocation, setIsResolvingLocation] = useState(Boolean(initialLocationId));
  const [resolvedLabels, setResolvedLabels] =
    useState<SelectedLocationData | null>(null);

  const {
    states,
    cities,
    neighborhoods,
    loadingStates,
    loadingCities,
    loadingNeighborhoods,
    statesError,
    citiesError,
    neighborhoodsError,
    retryStates,
    retryCities,
    retryNeighborhoods,
  } = useLocationCascade(selectedStateId, selectedCityId);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolveAttempt, setResolveAttempt] = useState(0);
  // Ref (não o state) guarda a execução: incluir isResolvingLocation nas deps
  // fazia o cleanup invalidar a própria promessa e travar em "resolvendo".
  const resolvingRef = useRef(false);

  useEffect(() => {
    if (!initialLocationId || selectedStateId || resolvingRef.current) return;

    let isMounted = true;
    resolvingRef.current = true;
    setIsResolvingLocation(true);
    setResolveError(null);

    const repository = createLocationRepository();
    Promise.all([
      repository.findById(initialLocationId),
      repository.findAncestors(initialLocationId, true),
    ])
      .then(([currentLocation, ancestors]) => {
        if (!isMounted) return;
        setIsResolvingLocation(false);

        const state = ancestors.find((location) => location.type === "state");
        const city = ancestors.find((location) => location.type === "city");
        const locality = ancestors.find((location) =>
          isSelectableLocalityType(location.type),
        );

        if (state) setSelectedStateId(state.id);
        if (city) setSelectedCityId(city.id);

        if (locality) {
          setSelectedNeighborhoodId(locality.id);
          setResolvedLabels({
            stateId: state?.id || "",
            cityId: city?.id || "",
            neighborhoodId: locality.id,
            stateName: state?.name || "",
            cityName: city?.name || "",
            neighborhoodName: locality.name,
          });
          return;
        }

        if (currentLocation?.type === "city" && (cityOnly || allowCityOnly)) {
          setSelectedNeighborhoodId(null);
          setResolvedLabels({
            stateId: state?.id || "",
            cityId: currentLocation.id,
            neighborhoodId: currentLocation.id,
            stateName: state?.name || "",
            cityName: currentLocation.name,
            neighborhoodName: currentLocation.name,
          });
        }
      })
      .catch((error) => {
        if (!isMounted) return;
        logger.error("Erro ao resolver localizacao inicial do TerritorialSelector", error);
        setResolveError("Não foi possível carregar a localização salva.");
      })
      .finally(() => {
        resolvingRef.current = false;
        // Sem guarda de isMounted: o sucesso seta selectedStateId, o cleanup
        // roda antes do finally e travaria isResolvingLocation em true.
        setIsResolvingLocation(false);
      });

    return () => {
      isMounted = false;
      setIsResolvingLocation(false);
    };
  }, [initialLocationId, selectedStateId, cityOnly, allowCityOnly, resolveAttempt]);

  useEffect(() => {
    if (initialLocationId) return;
    if (selectedStateId) return;
    if (!preferredStateName) return;
    if (loadingStates || states.length === 0) return;

    const preferred = normalizeValue(preferredStateName);
    const matched = states.find((item) => normalizeValue(item.name) === preferred);
    if (matched) {
      setSelectedStateId(matched.id);
    }
  }, [initialLocationId, selectedStateId, preferredStateName, loadingStates, states]);

  useEffect(() => {
    if (initialLocationId) return;
    if (!selectedStateId || selectedCityId) return;
    if (!preferredCityName) return;
    if (loadingCities || cities.length === 0) return;

    const preferred = normalizeValue(preferredCityName);
    const matched = cities.find((item) => normalizeValue(item.name) === preferred);
    if (matched) {
      setSelectedCityId(matched.id);
    }
  }, [initialLocationId, selectedStateId, selectedCityId, preferredCityName, loadingCities, cities]);

  useEffect(() => {
    if (initialLocationId) return;
    if (!selectedCityId || selectedNeighborhoodId) return;
    if (!preferredNeighborhoodName) return;
    if (loadingNeighborhoods || neighborhoods.length === 0) return;

    const preferred = normalizeValue(preferredNeighborhoodName);
    const preferredTokens = tokenizeValue(preferredNeighborhoodName);
    const exact = neighborhoods.find((item) => normalizeValue(item.name) === preferred);
    if (exact) {
      setSelectedNeighborhoodId(exact.id);
      return;
    }

    const partial = neighborhoods.find((item) => {
      const name = normalizeValue(item.name);
      return name.includes(preferred) || preferred.includes(name);
    });
    if (partial) {
      setSelectedNeighborhoodId(partial.id);
      return;
    }

    const byTokens = neighborhoods.find((item) => {
      const nameTokens = tokenizeValue(item.name);
      if (preferredTokens.length === 0 || nameTokens.length === 0) return false;
      const matchedCount = preferredTokens.filter((token) =>
        nameTokens.some((candidate) => candidate.includes(token) || token.includes(candidate)),
      ).length;
      return matchedCount >= Math.min(2, preferredTokens.length);
    });
    if (byTokens) {
      setSelectedNeighborhoodId(byTokens.id);
    }
  }, [
    initialLocationId,
    selectedCityId,
    selectedNeighborhoodId,
    preferredNeighborhoodName,
    loadingNeighborhoods,
    neighborhoods,
  ]);

  const selectedLocationData = useMemo<SelectedLocationData | null>(() => {
    const state = states.find((item) => item.id === selectedStateId);
    const city = cities.find((item) => item.id === selectedCityId);
    const neighborhood = neighborhoods.find(
      (item) => item.id === selectedNeighborhoodId,
    );

    if (cityOnly && selectedCityId && state && city) {
      return {
        stateId: state.id,
        cityId: city.id,
        neighborhoodId: city.id,
        stateName: state.name,
        cityName: city.name,
        neighborhoodName: city.name,
      };
    }

    if (selectedNeighborhoodId && state && city && neighborhood) {
      return {
        stateId: state.id,
        cityId: city.id,
        neighborhoodId: neighborhood.id,
        stateName: state.name,
        cityName: city.name,
        neighborhoodName: neighborhood.name,
      };
    }

    if (allowCityOnly && selectedCityId && state && city) {
      return {
        stateId: state.id,
        cityId: city.id,
        neighborhoodId: city.id,
        stateName: state.name,
        cityName: city.name,
        neighborhoodName: city.name,
      };
    }

    return resolvedLabels;
  }, [
    allowCityOnly,
    cities,
    cityOnly,
    neighborhoods,
    resolvedLabels,
    selectedCityId,
    selectedNeighborhoodId,
    selectedStateId,
    states,
  ]);

  useEffect(() => {
    if (isResolvingLocation) return;

    if (!selectedLocationData) {
      onLocationChange(null, null);
      return;
    }

    const selectedId =
      cityOnly || (allowCityOnly && !selectedNeighborhoodId)
        ? selectedLocationData.cityId
        : selectedLocationData.neighborhoodId;

    onLocationChange(selectedId, selectedLocationData);
  }, [
    allowCityOnly,
    cityOnly,
    isResolvingLocation,
    onLocationChange,
    selectedLocationData,
    selectedNeighborhoodId,
  ]);

  const handleStateChange = (stateId: string) => {
    // O Select avisa sozinho (com vazio ou com o mesmo valor) quando a lista
    // chega depois da escolha; isso não é uma troca feita pela pessoa.
    if (!stateId || stateId === selectedStateId) return;
    setResolvedLabels(null);
    setSelectedStateId(stateId);
    setSelectedCityId(null);
    setSelectedNeighborhoodId(null);
  };

  const handleCityChange = (cityId: string) => {
    if (!cityId || cityId === selectedCityId) return;
    setResolvedLabels(null);
    setSelectedCityId(cityId);
    setSelectedNeighborhoodId(null);
  };

  const handleNeighborhoodChange = (neighborhoodId: string) => {
    if (!neighborhoodId || neighborhoodId === selectedNeighborhoodId) return;
    setResolvedLabels(null);
    setSelectedNeighborhoodId(neighborhoodId);
  };

  const isLoadingInitialState = isResolvingLocation && !selectedStateId;
  const hasMunicipalNeighborhoods = neighborhoods.some(
    (item) => item.type === LocationType.NEIGHBORHOOD,
  );
  const localityLabel = hasMunicipalNeighborhoods ? "Bairro" : "Distrito";
  const visibleLocalityLabel = labels.neighborhood || localityLabel;
  const selectLocalityText = `Selecione o ${visibleLocalityLabel.toLowerCase()}`;

  return (
    <div className="space-y-4">
      {resolveError && (
        <CascadeError
          message={resolveError}
          onRetry={() => setResolveAttempt((n) => n + 1)}
        />
      )}
      <div>
        <Label htmlFor="territorial-state">{labels.state || "Estado (UF)"} *</Label>
        {loadingStates || isLoadingInitialState ? (
          <div className="flex h-12 items-center gap-2 rounded-xl border bg-muted px-3">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-base text-muted-foreground">Carregando estados…</span>
          </div>
        ) : (
          <Select value={selectedStateId || "none"} onValueChange={handleStateChange}>
            <SelectTrigger id="territorial-state">
              <SelectValue placeholder="Selecione o estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" disabled>
                Selecione o estado
              </SelectItem>
              {states.map((state) => (
                <SelectItem key={state.id} value={state.id}>
                  {getStateByNameOrCode(state.name)?.name ?? state.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {statesError && <CascadeError message={statesError} onRetry={retryStates} />}
      </div>

      {(!progressiveReveal || Boolean(selectedStateId)) && (
        <div>
          <Label htmlFor="territorial-city">{labels.city || "Cidade"} *</Label>
          {loadingCities ? (
            <div className="flex h-12 items-center gap-2 rounded-xl border bg-muted px-3">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-base text-muted-foreground">Carregando cidades…</span>
            </div>
          ) : (
            <Select
              value={selectedCityId || "none"}
              onValueChange={handleCityChange}
              disabled={!selectedStateId || cities.length === 0}
            >
              <SelectTrigger id="territorial-city">
                <SelectValue
                  placeholder={
                    selectedStateId ? "Selecione a cidade" : "Selecione o estado primeiro"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none" disabled>
                  Selecione a cidade
                </SelectItem>
                {cities.map((city) => (
                  <SelectItem key={city.id} value={city.id}>
                    {city.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {citiesError && <CascadeError message={citiesError} onRetry={retryCities} />}
        </div>
      )}

      {!cityOnly && (!progressiveReveal || Boolean(selectedCityId)) && (
        <div>
          <Label htmlFor="territorial-neighborhood">
            {visibleLocalityLabel} {!allowCityOnly && "*"}
          </Label>
          {loadingNeighborhoods ? (
            <div className="flex h-12 items-center gap-2 rounded-xl border bg-muted px-3">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-base text-muted-foreground">Carregando bairros…</span>
            </div>
          ) : (
            <Select
              value={selectedNeighborhoodId || "none"}
              onValueChange={handleNeighborhoodChange}
              disabled={!selectedCityId || neighborhoods.length === 0}
            >
              <SelectTrigger id="territorial-neighborhood">
                <SelectValue
                  placeholder={
                    selectedCityId ? selectLocalityText : "Selecione a cidade primeiro"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none" disabled>
                  {selectLocalityText}
                </SelectItem>
                {neighborhoods.map((neighborhood) => (
                  <SelectItem key={neighborhood.id} value={neighborhood.id}>
                    {neighborhood.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {neighborhoodsError && (
            <CascadeError message={neighborhoodsError} onRetry={retryNeighborhoods} />
          )}
          {selectedCityId && !loadingNeighborhoods && !neighborhoodsError && neighborhoods.length === 0 && (
            <p className="mt-1 text-sm text-destructive">
              Nenhum bairro ou distrito ativo encontrado para esta cidade.
            </p>
          )}
          {allowCityOnly && (
            <p className="mt-1 text-sm text-muted-foreground">
              Opcional: deixe em branco para abranger toda a cidade.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
