import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";
import type { Business } from "../sections/types";

/**
 * Busca textual da landing de Empresas com o SSOT do Perto de mim/mapa
 * (`matchesNearbySearch`: NFD sem diacríticos, multi-termo, todos os
 * termos). Antes era `toLowerCase().includes(frase)` num campo só —
 * "farmacia" não achava "Farmácia" e "beleza salao" não casava nome +
 * categoria, vazio falso mesmo com a empresa já carregada. Termo
 * impesquisável ("%%%") não casa nada, nunca lista tudo; consulta vazia
 * não filtra.
 */
export function matchesBusinessLandingSearch(
  business: Pick<Business, "name" | "category" | "description">,
  query: string,
): boolean {
  const searchableText = [business.name, business.category, business.description]
    .filter(Boolean)
    .join(" ");
  return matchesNearbySearch(searchableText, query);
}
