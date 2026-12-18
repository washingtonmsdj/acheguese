/**
 * Tree utilities para Admin Territory Management
 *
 * SSOT: Funções utilitárias centralizadas
 * Sem gambiarras: Código limpo e testável
 */

import type { TerritoryNode } from "../sections/types";

export interface TerritoryTree {
  readonly roots: TerritoryNode[];
  /** Nós cuja localização-mãe não está nesta leitura (exibidos na raiz). */
  readonly orphanIds: readonly string[];
}

/**
 * Constrói uma árvore hierárquica a partir de uma lista plana de localizações.
 *
 * Fail-closed: leitura estruturalmente impossível (id ausente/duplicado,
 * ciclo de `parent_id`) lança — nunca vira árvore vazia ou parcial afirmada
 * como completa. Órfão (mãe fora desta leitura, ex.: filtro de ocultos)
 * aparece na raiz e é reportado em `orphanIds`, em vez de sumir.
 */
export function buildTree(locations: readonly TerritoryNode[]): TerritoryTree {
  const map = new Map<string, TerritoryNode>();

  for (const loc of locations) {
    if (!loc || typeof loc.id !== "string" || loc.id.trim() === "") {
      throw new Error("Localização sem id válido na leitura de territórios");
    }
    if (map.has(loc.id)) {
      throw new Error(`Localização duplicada na leitura de territórios: ${loc.id}`);
    }
    map.set(loc.id, { ...loc, children: [] });
  }

  const roots: TerritoryNode[] = [];
  const orphanIds: string[] = [];

  for (const node of map.values()) {
    if (!node.parent_id) {
      roots.push(node);
    } else if (map.has(node.parent_id)) {
      map.get(node.parent_id)!.children!.push(node);
    } else {
      orphanIds.push(node.id);
      roots.push(node);
    }
  }

  // Todo nó tem de ser alcançável a partir de uma raiz; o que sobra está
  // preso num ciclo de parent_id e não pode sumir em silêncio.
  const visited = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (visited.has(node.id)) continue;
    visited.add(node.id);
    stack.push(...(node.children ?? []));
  }
  if (visited.size !== map.size) {
    const unreachable = [...map.keys()].filter((id) => !visited.has(id));
    throw new Error(
      `Ciclo de parent_id na leitura de territórios: ${unreachable.join(", ")}`,
    );
  }

  return { roots, orphanIds };
}
