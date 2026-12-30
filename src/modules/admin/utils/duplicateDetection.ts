/**
 * Duplicate detection utilities para Admin Territory Management
 *
 * SSOT: Funções utilitárias centralizadas
 * Sem gambiarras: Código limpo e testável
 *
 * Honestidade (onda 337): o mesmo território (mesmo id) repetido na
 * leitura não é duplicado de si mesmo; nome/slug vazio não é duplicado
 * inventado; caixa e espaços não escondem duplicado visual/de URL.
 */

import type { TerritoryNode, VisualDuplicate, SlugDuplicate } from "../sections/types";

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

function normalizeSlug(slug: string): string {
  return slug.trim().toLocaleLowerCase("pt-BR");
}

/**
 * Detecta duplicados visuais (por nome normalizado e tipo),
 * contando cada território (id) uma única vez.
 */
export function detectVisualDuplicates(
  locations: readonly TerritoryNode[]
): VisualDuplicate[] {
  const groups = new Map<string, Map<string, TerritoryNode>>();

  for (const loc of locations) {
    const normalized = normalizeName(loc.name ?? "");
    if (!normalized) continue;
    const key = `${loc.type}\u0000${normalized}`;
    let group = groups.get(key);
    if (!group) {
      group = new Map();
      groups.set(key, group);
    }
    if (!group.has(loc.id)) group.set(loc.id, loc);
  }

  return Array.from(groups.values())
    .map((group) => Array.from(group.values()))
    .filter((locs) => locs.length > 1)
    .map((locs) => ({
      name: locs[0].name.trim().replace(/\s+/g, " "),
      type: locs[0].type,
      count: locs.length,
      locations: locs,
    }));
}

/**
 * Detecta duplicados por slug normalizado (caixa/espaços colidem na
 * URL), ignorando slug vazio e contando cada id uma única vez.
 */
export function detectSlugDuplicates(
  locations: readonly TerritoryNode[]
): SlugDuplicate[] {
  const bySlug = new Map<string, Set<string>>();

  for (const loc of locations) {
    const slug = normalizeSlug(loc.slug ?? "");
    if (!slug) continue;
    let ids = bySlug.get(slug);
    if (!ids) {
      ids = new Set();
      bySlug.set(slug, ids);
    }
    ids.add(loc.id);
  }

  return Array.from(bySlug.entries())
    .filter(([, ids]) => ids.size > 1)
    .map(([slug, ids]) => ({ slug, count: ids.size }));
}
