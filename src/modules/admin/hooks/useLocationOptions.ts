/**
 * useLocationOptions
 *
 * Hook autorizado para leitura de cidades e bairros canônicos.
 * Usa LocationService (camada de domínio) — sem query direta no componente.
 */

import { useQuery } from '@tanstack/react-query';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { LocationStatus, LocationType, type Location } from '@/core/location/types';

const repo = createLocationRepository();

/** Busca todas as cidades ativas */
export function useCities() {
  return useQuery<Location[]>({
    queryKey: ['locations', 'cities'],
    queryFn: async () => {
      if (repo.findActiveByTypes) return repo.findActiveByTypes([LocationType.CITY]);
      const result = await repo.findAll();
      return result.filter((l) => l.type === 'city' && l.status === LocationStatus.ACTIVE);
    },
    staleTime: 5 * 60 * 1000,
  });
}

const DISTRICT_PAGE_SIZE = 500;

/**
 * Busca TODOS os bairros ativos de uma cidade, página a página.
 * Lista parcial/truncada nunca é entregue como completa: total inválido,
 * divergente entre páginas, duplicado ou página vazia antes do total
 * declarado viram erro de leitura.
 */
export async function fetchAllActiveDistricts(cityId: string): Promise<Location[]> {
  const locations: Location[] = [];
  const seenIds = new Set<string>();
  let total: number | null = null;

  for (let page = 1; total === null || locations.length < total; page += 1) {
    const result = await repo.findChildren(cityId, {
      type: LocationType.DISTRICT,
      status: LocationStatus.ACTIVE,
      page,
      page_size: DISTRICT_PAGE_SIZE,
    });
    if (
      !Array.isArray(result?.locations) ||
      !Number.isInteger(result.total_count) ||
      result.total_count < 0 ||
      (total !== null && result.total_count !== total)
    ) {
      throw new Error('Leitura de bairros incompleta ou inconsistente');
    }
    total = result.total_count;
    if (result.locations.length === 0 && locations.length < total) {
      throw new Error('Leitura de bairros incompleta ou inconsistente');
    }
    for (const location of result.locations) {
      if (!location?.id || seenIds.has(location.id)) {
        throw new Error('Leitura de bairros incompleta ou inconsistente');
      }
      seenIds.add(location.id);
      locations.push(location);
    }
    if (locations.length > total) {
      throw new Error('Leitura de bairros incompleta ou inconsistente');
    }
  }
  return locations;
}

/** Busca bairros ativos de uma cidade */
export function useDistricts(cityId: string | undefined) {
  return useQuery<Location[]>({
    queryKey: ['locations', 'districts', cityId],
    queryFn: async () => {
      if (!cityId) return [];
      return fetchAllActiveDistricts(cityId);
    },
    enabled: !!cityId,
    staleTime: 5 * 60 * 1000,
  });
}

