/**
 * Busca textual do Perto de mim sem depender de acento: quem digita
 * "farmacia" ou "sao cristovao" no celular precisa achar "Farmácia" /
 * "São Cristóvão". Normaliza os dois lados (NFD sem diacríticos,
 * minúsculas, espaços colapsados) antes de comparar.
 */
export function normalizeNearbySearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ")
    .trim();
}

/** Todos os termos da consulta precisam aparecer no texto buscável. */
export function matchesNearbySearch(
  searchableText: string,
  query: string,
): boolean {
  const normalizedQuery = normalizeNearbySearchText(query);
  if (!normalizedQuery) return true;
  const haystack = normalizeNearbySearchText(searchableText);
  return normalizedQuery
    .split(" ")
    .every((term) => haystack.includes(term));
}
