/**
 * useLocationsByState
 * 
 * Hook para buscar cidades de um estado específico.
 * Escalável: carrega sob demanda ao expandir um estado.
 */

import { useQuery } from '@tanstack/react-query';
import { createLocationRepository } from '../repositories/createLocationRepository';
import { LOCATION_PAGINATION, LocationStatus, LocationType, type Location } from '../types';

export function useLocationsByState(stateCode: string | null) {
  return useQuery({
    queryKey: ['locations', 'by-state', stateCode],
    queryFn: async () => {
      if (!stateCode) return [];
      const repo = createLocationRepository();
      const code = stateCode.toLowerCase();
      // Cidades ativas sob /br/<uf>/ filtradas no servidor (#305);
      // fallback mantém a semântica antiga sem findActiveByTypesAndPathPrefix.
      const cities = repo.findActiveByTypesAndPathPrefix
        ? await repo.findActiveByTypesAndPathPrefix([LocationType.CITY], `/br/${code}/`)
        : (await repo.findAll()).filter(
            (loc) => loc.type === LocationType.CITY && loc.status === 'active',
          );
      return cities.filter((loc) => {
        const parts = loc.geographic_path.split('/').filter(Boolean);
        return parts[1] === code;
      });
    },
    enabled: !!stateCode,
    staleTime: 10 * 60 * 1000,
  });
}

export function useDistrictsByCity(cityId: string | null) {
  return useQuery({
    queryKey: ['locations', 'districts-by-city', cityId],
    queryFn: async () => {
      if (!cityId) return [];
      const repo = createLocationRepository();
      // Filhos diretos por nível, paginado completo (#305), sem varrer a tabela.
      const fetchChildren = async (type: LocationType): Promise<Location[]> => {
        const pageSize = LOCATION_PAGINATION.MAX_PAGE_SIZE;
        const items: Location[] = [];
        for (let page = 1; ; page += 1) {
          const result = await repo.findChildren(cityId, {
            type,
            status: LocationStatus.ACTIVE,
            page,
            page_size: pageSize,
          });
          items.push(...result.locations);
          if (result.locations.length < pageSize) break;
        }
        return items;
      };
      const neighborhoods = await fetchChildren(LocationType.NEIGHBORHOOD);
      if (neighborhoods.length > 0) return neighborhoods;
      return fetchChildren(LocationType.DISTRICT);
    },
    enabled: !!cityId,
    staleTime: 10 * 60 * 1000,
  });
}
