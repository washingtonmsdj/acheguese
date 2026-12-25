import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca de bairro do onboarding sobre o SSOT `matchesNearbySearch`:
 * acento/caixa dobrados dos dois lados e multi-termo AND em qualquer
 * ordem ("cristovao sao" acha "São Cristóvão"). Consulta vazia/só
 * espaços não filtra; termo impesquisável ("%%%", "___") não casa
 * nada — nunca volta a lista toda como se fosse resultado.
 */
export function matchesNeighborhoodSearch(
  neighborhood: string,
  query: string,
): boolean {
  return matchesNearbySearch(neighborhood, query);
}

export function filterNeighborhoodsBySearch(
  neighborhoods: readonly string[],
  query: string,
): string[] {
  if (!query.trim()) return [...neighborhoods];
  return neighborhoods.filter((neighborhood) =>
    matchesNeighborhoodSearch(neighborhood, query),
  );
}
