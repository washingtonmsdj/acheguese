import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca textual do catálogo público da empresa com o SSOT do Perto de
 * mim/mapa (`matchesNearbySearch`: NFD sem diacríticos, multi-termo,
 * todos os termos). Antes era `toLowerCase().includes(frase)` num
 * campo só — "acai" não achava "Açaí 500ml" e "500ml acai" não casava
 * nome + descrição, vazio falso mesmo com o produto já carregado.
 * Termo impesquisável ("%%%") não casa nada, nunca lista tudo;
 * consulta vazia não filtra.
 */
export function matchesCatalogProductSearch(
  product: {
    name: string;
    description?: string | null;
    category?: string | null;
  },
  query: string,
): boolean {
  const searchableText = [product.name, product.description, product.category]
    .filter(Boolean)
    .join(" ");
  return matchesNearbySearch(searchableText, query);
}
