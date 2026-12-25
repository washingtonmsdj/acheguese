/**
 * useLocationCascade
 *
 * Loads states -> cities -> localities from the canonical `locations` table.
 *
 * SSOT:
 * - official municipal neighborhoods use type=neighborhood;
 * - IBGE districts use type=district and are only used as national coverage
 *   when the city does not have municipal neighborhoods registered yet.
 */

import { useCallback, useEffect, useState } from "react";
import { createLocationRepository } from "../repositories/createLocationRepository";
import { LOCATION_PAGINATION, LocationStatus, LocationType } from "../types";
import { normalizePersistedTextEncoding } from "@/shared/utils/textEncodingRepair";

export interface LocationOption {
  id: string;
  name: string;
  slug: string;
  geographic_path: string;
  type: LocationType;
}

interface UseLocationCascadeReturn {
  states: LocationOption[];
  cities: LocationOption[];
  neighborhoods: LocationOption[];
  loadingStates: boolean;
  loadingCities: boolean;
  loadingNeighborhoods: boolean;
  /** Erro de leitura por nível: erro NUNCA vira lista vazia silenciosa. */
  statesError: string | null;
  citiesError: string | null;
  neighborhoodsError: string | null;
  retryStates: () => void;
  retryCities: () => void;
  retryNeighborhoods: () => void;
}

function toOption(loc: {
  id: string;
  name: string;
  slug: string;
  geographic_path: string;
  type: LocationType;
}): LocationOption {
  return {
    id: loc.id,
    name: normalizePersistedTextEncoding(loc.name),
    slug: loc.slug,
    geographic_path: loc.geographic_path,
    type: loc.type,
  };
}


export async function fetchAllChildrenByType(
  parentId: string,
  type: LocationType,
): Promise<LocationOption[]> {
  const repo = createLocationRepository();
  const pageSize = LOCATION_PAGINATION.MAX_PAGE_SIZE;
  let page = 1;
  const items: LocationOption[] = [];

  while (true) {
    const result = await repo.findChildren(parentId, {
      type,
      status: LocationStatus.ACTIVE,
      page,
      page_size: pageSize,
    });

    items.push(...result.locations.map(toOption));

    if (result.locations.length < pageSize) {
      break;
    }
    page += 1;
  }

  return items.sort((a, b) => a.name.localeCompare(b.name));
}

export async function fetchSelectableLocalities(parentCityId: string): Promise<LocationOption[]> {
  const municipalNeighborhoods = await fetchAllChildrenByType(
    parentCityId,
    LocationType.NEIGHBORHOOD,
  );

  if (municipalNeighborhoods.length > 0) {
    return municipalNeighborhoods;
  }

  return fetchAllChildrenByType(parentCityId, LocationType.DISTRICT);
}

export function useCityLocalities(selectedCityId: string | null): {
  localities: LocationOption[];
  loadingLocalities: boolean;
  localitiesError: string | null;
  retryLocalities: () => void;
} {
  const [localities, setLocalities] = useState<LocationOption[]>([]);
  const [loadingLocalities, setLoadingLocalities] = useState(false);
  const [localitiesError, setLocalitiesError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retryLocalities = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!selectedCityId) {
      setLocalities([]);
      setLocalitiesError(null);
      setLoadingLocalities(false);
      return;
    }

    let cancelled = false;
    setLoadingLocalities(true);
    setLocalities([]);
    setLocalitiesError(null);

    fetchSelectableLocalities(selectedCityId)
      .then((result) => {
        if (!cancelled) setLocalities(result);
      })
      .catch(() => {
        if (!cancelled) {
          setLocalities([]);
          setLocalitiesError("Não foi possível carregar os bairros desta cidade.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLocalities(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCityId, attempt]);

  return { localities, loadingLocalities, localitiesError, retryLocalities };
}

export function useLocationCascade(
  selectedStateId: string | null,
  selectedCityId: string | null,
): UseLocationCascadeReturn {
  const [states, setStates] = useState<LocationOption[]>([]);
  const [cities, setCities] = useState<LocationOption[]>([]);
  const [neighborhoods, setNeighborhoods] = useState<LocationOption[]>([]);
  const [loadingStates, setLoadingStates] = useState(true);
  const [loadingCities, setLoadingCities] = useState(false);
  const [loadingNeighborhoods, setLoadingNeighborhoods] = useState(false);
  const [statesError, setStatesError] = useState<string | null>(null);
  const [citiesError, setCitiesError] = useState<string | null>(null);
  const [neighborhoodsError, setNeighborhoodsError] = useState<string | null>(null);
  const [statesAttempt, setStatesAttempt] = useState(0);
  const [citiesAttempt, setCitiesAttempt] = useState(0);
  const [neighborhoodsAttempt, setNeighborhoodsAttempt] = useState(0);
  const retryStates = useCallback(() => setStatesAttempt((n) => n + 1), []);
  const retryCities = useCallback(() => setCitiesAttempt((n) => n + 1), []);
  const retryNeighborhoods = useCallback(
    () => setNeighborhoodsAttempt((n) => n + 1),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setLoadingStates(true);
    setStatesError(null);
    const repo = createLocationRepository();
    (repo.findActiveByTypes
      ? repo.findActiveByTypes([LocationType.STATE])
      : repo.findAll())
      .then((all) => {
        if (cancelled) return;
        setStates(
          all
            .filter((l) => l.type === LocationType.STATE && l.status === LocationStatus.ACTIVE)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(toOption),
        );
      })
      .catch(() => {
        if (cancelled) return;
        setStates([]);
        setStatesError("Não foi possível carregar os estados.");
      })
      .finally(() => {
        if (!cancelled) setLoadingStates(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statesAttempt]);

  useEffect(() => {
    if (!selectedStateId) {
      setCities([]);
      setNeighborhoods([]);
      setCitiesError(null);
      setNeighborhoodsError(null);
      setLoadingCities(false);
      return;
    }

    let cancelled = false;
    setLoadingCities(true);
    setCities([]);
    setNeighborhoods([]);
    setCitiesError(null);

    fetchAllChildrenByType(selectedStateId, LocationType.CITY)
      .then((result) => {
        if (!cancelled) setCities(result);
      })
      .catch(() => {
        if (cancelled) return;
        setCities([]);
        setCitiesError("Não foi possível carregar as cidades deste estado.");
      })
      .finally(() => {
        if (!cancelled) setLoadingCities(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedStateId, citiesAttempt]);

  useEffect(() => {
    if (!selectedCityId) {
      setNeighborhoods([]);
      setNeighborhoodsError(null);
      setLoadingNeighborhoods(false);
      return;
    }

    let cancelled = false;
    setLoadingNeighborhoods(true);
    setNeighborhoods([]);
    setNeighborhoodsError(null);

    fetchSelectableLocalities(selectedCityId)
      .then((result) => {
        if (!cancelled) setNeighborhoods(result);
      })
      .catch(() => {
        if (cancelled) return;
        setNeighborhoods([]);
        setNeighborhoodsError("Não foi possível carregar os bairros desta cidade.");
      })
      .finally(() => {
        if (!cancelled) setLoadingNeighborhoods(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCityId, neighborhoodsAttempt]);

  return {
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
  };
}
