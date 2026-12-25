import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca local dos favoritos de gastronomia no SSOT do projeto
 * (`matchesNearbySearch`, o mesmo do Perto de mim/mapa): acento/caixa
 * dobrados dos dois lados e todos os termos da consulta precisam casar,
 * em qualquer ordem, entre nome, tipo de cozinha, descrição e tags.
 * Consulta vazia não filtra; consulta impesquisável (ex.: "%%%") não
 * casa nada — nunca lista tudo como se tivesse casado.
 */
export function matchesFavoriteSearch(
  favorite: {
    business_name: string;
    cuisine_type?: string | null;
    business_description?: string | null;
    tags?: readonly string[] | null;
  },
  query: string,
): boolean {
  return matchesNearbySearch(
    [
      favorite.business_name,
      favorite.cuisine_type,
      favorite.business_description,
      ...(favorite.tags ?? []),
    ]
      .filter(Boolean)
      .join(" "),
    query,
  );
}
