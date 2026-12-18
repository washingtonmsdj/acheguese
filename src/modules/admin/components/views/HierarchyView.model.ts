/**
 * Estado honesto da view hierárquica de territórios.
 *
 * - Busca sem resultado não é território vazio: os nós somem da árvore,
 *   então a view precisa dizer que foi a busca (resíduo da onda 341A).
 * - Grupo cuja cidade-âncora não está nesta leitura (fora do filtro ou
 *   fora da leitura) não tem onde pendurar na árvore: sumia em silêncio,
 *   embora contado no banner. Aqui ele é reportado, nunca descartado.
 * - Vazio de verdade só quando não há localização nem grupo na leitura.
 *
 * Busca pela SSOT `matchesNearbySearch` (sem acento, multi-termo), a
 * mesma semântica do nó da árvore: recursiva na subárvore, grupos
 * ancorados nela e bairros membros do grupo.
 */
import {
  matchesNearbySearch,
  normalizeNearbySearchText,
} from "@/core/nearby/utils/nearbySearch";
import type { TerritoryNode } from "../../sections/types";

export interface HierarchyViewState {
  readonly kind: "empty" | "search-empty" | "ready";
  /** Grupos sem âncora nesta leitura (na busca, só os que casam). */
  readonly orphanGroups: readonly TerritoryNode[];
  /** Algum nó/grupo ancorado casa a busca (sem busca: árvore não vazia). */
  readonly hasVisibleTreeMatch: boolean;
}

interface HierarchyViewStateInput {
  readonly tree: readonly TerritoryNode[];
  readonly groups: readonly TerritoryNode[];
  readonly allLocations: readonly TerritoryNode[];
  readonly searchQuery: string;
}

export function deriveHierarchyViewState({
  tree,
  groups,
  allLocations,
  searchQuery,
}: HierarchyViewStateInput): HierarchyViewState {
  const hasSearch = searchQuery.trim().length > 0;
  // Termo que normaliza para vazio (só acento/pontuação) não casa nada:
  // falha fechado em vez de fingir "sem busca" via matchesNearbySearch.
  const searchable = hasSearch && normalizeNearbySearchText(searchQuery).length > 0;
  const matches = (node: TerritoryNode): boolean =>
    searchable && matchesNearbySearch(`${node.name} ${node.slug}`, searchQuery);

  const locationById = new Map(allLocations.map((loc) => [loc.id, loc]));
  const groupMatches = (group: TerritoryNode): boolean =>
    matches(group) ||
    (group.member_ids ?? []).some((id) => {
      const member = locationById.get(id);
      return member !== undefined && matches(member);
    });

  // Ids presentes na árvore (iterativo, imune a ciclo de children).
  const treeIds = new Set<string>();
  const stack: TerritoryNode[] = [...tree];
  let hasVisibleTreeMatch = !hasSearch && tree.length > 0;
  while (stack.length > 0) {
    const node = stack.pop() as TerritoryNode;
    if (treeIds.has(node.id)) continue;
    treeIds.add(node.id);
    if (matches(node)) hasVisibleTreeMatch = true;
    for (const child of node.children ?? []) stack.push(child);
  }

  const seenGroupIds = new Set<string>();
  const orphanGroups: TerritoryNode[] = [];
  for (const group of groups) {
    if (seenGroupIds.has(group.id)) continue;
    seenGroupIds.add(group.id);
    if (group.parent_id !== null && treeIds.has(group.parent_id)) {
      if (groupMatches(group)) hasVisibleTreeMatch = true;
      continue;
    }
    if (!hasSearch || groupMatches(group)) orphanGroups.push(group);
  }

  if (tree.length === 0 && groups.length === 0) {
    return { kind: "empty", orphanGroups, hasVisibleTreeMatch };
  }
  if (hasSearch && !hasVisibleTreeMatch && orphanGroups.length === 0) {
    return { kind: "search-empty", orphanGroups, hasVisibleTreeMatch };
  }
  return { kind: "ready", orphanGroups, hasVisibleTreeMatch };
}
