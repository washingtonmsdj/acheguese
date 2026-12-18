/** Filtros puros de classificados: busca, preço, condição e ordenação. */

import { formatBrlNoCents } from "@/shared/utils/currency";

export function normalizeClassifiedSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface ClassifiedSearchable {
  title: string;
  description?: string | null;
  category?: string | null;
  territory: { name: string };
  seller_name?: string | null;
}

/** Todos os termos precisam aparecer (sem acento/caixa) em algum campo. */
export function matchesClassifiedSearch(
  item: ClassifiedSearchable,
  search: string,
): boolean {
  const terms = normalizeClassifiedSearchText(search).split(" ").filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = normalizeClassifiedSearchText(
    [item.title, item.description ?? "", item.category ?? "", item.territory.name, item.seller_name ?? ""].join(" "),
  );
  return terms.every((term) => haystack.includes(term));
}

export interface ClassifiedPriceRange {
  priceMin?: number;
  priceMax?: number;
}

/**
 * Normaliza a faixa: 0 é teto válido (só grátis), NaN/negativo é ignorado
 * e faixa invertida é ordenada em vez de devolver lista vazia silenciosa.
 */
export function normalizeClassifiedPriceRange(
  priceMin?: number,
  priceMax?: number,
): ClassifiedPriceRange {
  const valid = (v?: number) =>
    v !== undefined && Number.isFinite(v) && v >= 0 ? v : undefined;
  let min = valid(priceMin);
  let max = valid(priceMax);
  if (min !== undefined && max !== undefined && min > max) {
    [min, max] = [max, min];
  }
  return { priceMin: min, priceMax: max };
}

export function matchesClassifiedPrice(
  price: number | null,
  range: ClassifiedPriceRange,
): boolean {
  // Sob consulta (null) não tem preço: fora de qualquer faixa, dentro sem faixa.
  if (price === null) {
    return range.priceMin === undefined && range.priceMax === undefined;
  }
  if (!Number.isFinite(price) || price < 0) return false;
  if (range.priceMin !== undefined && price < range.priceMin) return false;
  if (range.priceMax !== undefined && price > range.priceMax) return false;
  return true;
}

/**
 * Preço persistido por tipo: doação/grátis = 0, sob consulta = null
 * (coluna price é nullable), fixo/negociável = valor finito > 0 ou null
 * quando inválido — nunca NaN/negativo gravado.
 */
export function resolveClassifiedPrice(
  priceType: string,
  priceInput: string,
): number | null {
  if (priceType === "gratis") return 0;
  if (priceType === "sob_consulta") return null;
  const value = Number(priceInput.replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Doação é preço exatamente 0 — sob consulta (null) e inválido não são. */
export function isClassifiedDonation(price: number | null): boolean {
  return price === 0;
}

/** Filtro "só doações": desligado aceita tudo; ligado só preço 0. */
export function matchesClassifiedDonation(
  price: number | null,
  onlyDonations?: boolean,
): boolean {
  return !onlyDonations || isClassifiedDonation(price);
}

/** Rótulo único: 0 é doação ("Grátis"), null é "Sob consulta". */
export function classifiedPriceLabel(price: number | null): string {
  if (price === null || !Number.isFinite(price) || price < 0) {
    return "Sob consulta";
  }
  if (price === 0) return "Grátis";
  return formatBrlNoCents(price);
}

export interface SellerSearchable {
  name: string;
  territory_name?: string | null;
  featured_ads?: { title: string }[];
}

/** Busca de vendedor sem acento/caixa, multi-termo nome+bairro+anúncios. */
export function matchesSellerSearch(
  seller: SellerSearchable,
  search: string,
): boolean {
  const terms = normalizeClassifiedSearchText(search).split(" ").filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = normalizeClassifiedSearchText(
    [
      seller.name,
      seller.territory_name ?? "",
      ...(seller.featured_ads ?? []).map((ad) => ad.title),
    ].join(" "),
  );
  return terms.every((term) => haystack.includes(term));
}

/**
 * Ordenação da listagem (onda 292B): a UI oferecia menor/maior preço
 * e "relevante", mas o hook ignorava sortBy — a lista saía sempre na
 * ordem do backend (created_at desc) fingindo ter ordenado. Vocabulário
 * único aqui: recente | menor_price | maior_price. "relevante" saiu da
 * UI: não há sinal de relevância no dado, prometer seria inventar.
 * Legado "recent" e valor desconhecido caem em recente (ordem real do
 * backend), nunca em ordem arbitrária. Sob consulta (price null) não é
 * o mais barato nem o mais caro: vai por último nas duas direções.
 * Desempate determinístico: mais recente, depois id.
 */
export const CLASSIFIED_SORT_IDS = ["recente", "menor_price", "maior_price"] as const;
export type ClassifiedSortId = (typeof CLASSIFIED_SORT_IDS)[number];

export function normalizeClassifiedSort(sortBy?: string | null): ClassifiedSortId {
  return sortBy === "menor_price" || sortBy === "maior_price" ? sortBy : "recente";
}

export interface ClassifiedSortable {
  id: string;
  price: number | null;
  created_at: string;
}

function validPrice(price: number | null): number | null {
  return price !== null && Number.isFinite(price) && price >= 0 ? price : null;
}

export function sortClassifieds<T extends ClassifiedSortable>(
  items: readonly T[],
  sortBy?: string | null,
): T[] {
  const sort = normalizeClassifiedSort(sortBy);
  const byRecent = (a: T, b: T) =>
    b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
  return [...items].sort((a, b) => {
    if (sort === "recente") return byRecent(a, b);
    const pa = validPrice(a.price);
    const pb = validPrice(b.price);
    if (pa === null && pb === null) return byRecent(a, b);
    if (pa === null) return 1;
    if (pb === null) return -1;
    const byPrice = sort === "menor_price" ? pa - pb : pb - pa;
    return byPrice || byRecent(a, b);
  });
}

/**
 * Condição (onda 292B): anúncio sem condição declarada passava em
 * qualquer filtro (novo/seminovo/usado) — desconhecido não é match.
 * Só "todos"/ausente aceita tudo; o resto exige igualdade exata.
 */
export function matchesClassifiedCondition(
  condition: string | null | undefined,
  filter?: string | null,
): boolean {
  if (!filter || filter === "todos") return true;
  return condition === filter;
}
