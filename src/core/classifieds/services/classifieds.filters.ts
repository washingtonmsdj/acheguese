/** Filtros puros de classificados: busca sem acento e faixa de preço válida. */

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
  return price.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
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
