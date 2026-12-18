/**
 * Modelo puro do nó de localização da árvore territorial (admin).
 *
 * SSOT de busca/status/toggle do TerritoryTreeNode: a busca olha a
 * subárvore inteira (não só filhos diretos), status fora de `active`
 * nunca vira "Inativo" inventado e tipo sem toggle (país, grupo) não
 * apaga os descendentes.
 */
import {
  matchesNearbySearch,
  normalizeNearbySearchText,
} from "@/core/nearby/utils/nearbySearch";
import type { TerritoryNode } from "../../sections/types";

/** Tipos que expõem os switches Seletor/Landing/URL. */
const TOGGLEABLE_TYPES: ReadonlySet<string> = new Set([
  "state",
  "city",
  "district",
  "neighborhood",
]);

export function territoryNodeCanToggle(node: TerritoryNode): boolean {
  return TOGGLEABLE_TYPES.has(node.type);
}

/** Rótulo honesto do status; `active` não ganha badge. */
export function territoryNodeStatusLabel(
  node: TerritoryNode,
): string | null {
  switch (node.status) {
    case "active":
      return null;
    case "pending":
      return "Pendente";
    case "inactive":
      return "Inativo";
    default:
      return "Status desconhecido";
  }
}

export function hasTerritorySearch(searchQuery: string): boolean {
  return normalizeNearbySearchText(searchQuery).length > 0;
}

export function territoryNodeMatchesSearch(
  node: TerritoryNode,
  searchQuery: string,
): boolean {
  return matchesNearbySearch(`${node.name} ${node.slug}`, searchQuery);
}

/** Grupo casa pelo nome/slug ou por um bairro membro resolvido. */
export function territoryGroupMatchesSearch(
  group: TerritoryNode,
  allLocations: readonly TerritoryNode[],
  searchQuery: string,
): boolean {
  if (territoryNodeMatchesSearch(group, searchQuery)) return true;
  const memberIds = new Set(group.member_ids ?? []);
  if (memberIds.size === 0) return false;
  return allLocations.some(
    (loc) => memberIds.has(loc.id) && territoryNodeMatchesSearch(loc, searchQuery),
  );
}

/**
 * O nó aparece na busca se ele, qualquer descendente ou um grupo
 * ancorado na subárvore casa. Iterativo com visitados: ciclo de
 * parent_id nos dados não trava a tela.
 */
export function territorySubtreeMatchesSearch(
  node: TerritoryNode,
  groups: readonly TerritoryNode[],
  allLocations: readonly TerritoryNode[],
  searchQuery: string,
): boolean {
  if (!hasTerritorySearch(searchQuery)) return true;
  const visited = new Set<string>();
  const stack: TerritoryNode[] = [node];
  const subtreeIds = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop() as TerritoryNode;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    subtreeIds.add(current.id);
    if (territoryNodeMatchesSearch(current, searchQuery)) return true;
    for (const child of current.children ?? []) stack.push(child);
  }
  return groups.some(
    (group) =>
      group.parent_id !== null &&
      subtreeIds.has(group.parent_id) &&
      territoryGroupMatchesSearch(group, allLocations, searchQuery),
  );
}
