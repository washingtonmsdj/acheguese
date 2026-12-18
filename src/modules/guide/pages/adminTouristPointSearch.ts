import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca local da listagem admin de pontos turísticos sobre o SSOT
 * `matchesNearbySearch` (NFD sem diacríticos, todos os termos AND):
 * "francisco sao" e "pelourinho azulejos" acham o ponto já carregado.
 * Sem termo casa tudo; termo impesquisável ("%%%") não casa nada.
 */
export function matchesAdminTouristPointSearch(
  point: {
    title?: string | null;
    summary?: string | null;
    neighborhood?: string | null;
    location?: { name?: string | null } | null;
    city?: string | null;
  },
  query: string,
): boolean {
  return matchesNearbySearch(
    [point.title, point.summary, point.location?.name ?? point.neighborhood, point.city]
      .filter(Boolean)
      .join(" "),
    query,
  );
}
