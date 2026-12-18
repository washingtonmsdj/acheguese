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
  business: Pick<Business, "name" | "category" | "description"> &
    Partial<
      Pick<
        Business,
        "subcategoria" | "geographic_path" | "especialidades" | "tags"
      >
    >,
  query: string,
): boolean {
  // Haystack completo: o servidor casa nome/categoria/bairro
  // (`business.queries`); o refiltro no cliente não pode descartar esse
  // resultado — território (`geographic_path`, separadores viram espaço),
  // subcategoria, especialidades e tags também são pesquisáveis.
  const searchableText = [
    business.name,
    business.category,
    business.subcategoria ?? "",
    business.description,
    (business.geographic_path ?? "").replace(/[-_/]+/g, " "),
    ...(business.especialidades ?? []),
    ...(business.tags ?? []),
  ]
    .filter(Boolean)
    .join(" ");
  return matchesNearbySearch(searchableText, query);
}
