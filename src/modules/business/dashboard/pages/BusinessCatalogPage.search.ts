import {
  matchesNearbySearch,
  normalizeNearbySearchText,
} from "@/core/nearby/utils/nearbySearch";
import type { CatalogKind } from "@/core/business/services/businessCatalogService";

/** Rótulos exibidos no catálogo: fonte única do badge e da busca. */
export function catalogKindLabel(kind: CatalogKind): string {
  return kind === "product" ? "Produto" : "Serviço";
}

export function catalogActiveLabel(active: boolean): string {
  return active ? "Ativo" : "Inativo";
}

export interface BusinessCatalogSearchable {
  kind: CatalogKind;
  name: string;
  description: string;
  category: string;
  active: boolean;
}

/**
 * Busca local do catálogo da empresa sobre o SSOT de busca
 * (`matchesNearbySearch`): acento/caixa dobrados dos dois lados e
 * multi-termo AND em qualquer ordem entre nome, descrição, categoria e
 * os rótulos exibidos. Consulta vazia/só espaços não filtra; termo
 * impesquisável (`%%%`/`___`) não casa nada, nunca lista tudo.
 *
 * "ativo"/"inativo" são resolvidos como termo exato antes do SSOT:
 * como substring, "ativo" casaria dentro de "inativo" e listaria item
 * inativo numa busca por ativo.
 */
export function matchesBusinessCatalogSearch(
  item: BusinessCatalogSearchable,
  query: string,
): boolean {
  const terms = normalizeNearbySearchText(query).split(" ").filter(Boolean);
  const rest: string[] = [];
  for (const term of terms) {
    if (term === "ativo" || term === "inativo") {
      if (item.active !== (term === "ativo")) return false;
    } else {
      rest.push(term);
    }
  }
  const searchableText = [
    item.name,
    item.description,
    item.category,
    catalogKindLabel(item.kind),
  ]
    .filter(Boolean)
    .join(" ");
  return matchesNearbySearch(searchableText, rest.join(" "));
}
