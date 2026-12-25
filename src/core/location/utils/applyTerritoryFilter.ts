/**
 * applyTerritoryFilter - Utilitario para aplicar filtro territorial em queries Supabase
 *
 * SSOT: unica implementacao da logica de filtro territorial.
 *
 * Fail-closed: filtro malformado (scope desconhecido, id vazio, group
 * vazio/com id inválido) lança antes de tocar a query. Nunca devolver a
 * query sem filtro como se fosse o território pedido — isso vazaria
 * resultados de todos os territórios. "Sem filtro" só existe como
 * decisão explícita `scope: 'none'`.
 */

import type { TerritoryFilter } from '../types';

type TerritorialQuery = {
  eq: (column: string, value: string) => unknown;
  in: (column: string, values: string[]) => unknown;
};

function invalidFilter(reason: string): Error {
  return new Error(`Filtro territorial inválido: ${reason}`);
}

function requireLocationId(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw invalidFilter('location_id ausente ou vazio');
  }
  return value.trim();
}

/**
 * Aplica filtro territorial a uma query do Supabase.
 */
export function applyTerritoryFilter<T extends TerritorialQuery>(
  query: T,
  filter: TerritoryFilter,
): T {
  if (!filter || typeof filter !== 'object') {
    throw invalidFilter('filtro ausente');
  }

  switch (filter.scope) {
    case 'none':
      return query;
    case 'location':
      query.eq('location_id', requireLocationId(filter.location_id));
      return query;
    case 'group': {
      if (!Array.isArray(filter.location_ids) || filter.location_ids.length === 0) {
        throw invalidFilter('group sem location_ids');
      }
      // Valida todos antes de mutar a query; deduplica preservando ordem.
      const locationIds = [...new Set(filter.location_ids.map(requireLocationId))];
      query.in('location_id', locationIds);
      return query;
    }
    default:
      throw invalidFilter(`scope desconhecido: ${String((filter as { scope?: unknown }).scope)}`);
  }
}
