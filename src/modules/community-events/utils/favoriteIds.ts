/**
 * Lista de ids favoritos saneada: apara espaços, descarta vazio e
 * duplicata mantendo a primeira ocorrência (ordem de salvamento).
 */
export function normalizeFavoriteIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

export function addFavoriteId(ids: readonly string[], eventId: string): string[] {
  const id = eventId.trim();
  if (!id || ids.includes(id)) return [...ids];
  return [...ids, id];
}

export function removeFavoriteId(ids: readonly string[], eventId: string): string[] {
  return ids.filter((id) => id !== eventId);
}

/**
 * Rollback cirúrgico de uma remoção que falhou: recoloca só o id removido,
 * sem ressuscitar nem apagar o que mudou em paralelo (outro toggle, clear).
 */
export function restoreFavoriteId(
  current: readonly string[],
  eventId: string,
  previousIndex: number,
): string[] {
  if (current.includes(eventId)) return [...current];
  const at = Math.min(Math.max(previousIndex, 0), current.length);
  return [...current.slice(0, at), eventId, ...current.slice(at)];
}

/**
 * Rollback de um "limpar todos" que falhou: devolve os ids anteriores
 * unidos ao estado atual, sem duplicar e sem perder favorito novo.
 */
export function restoreClearedFavorites(
  current: readonly string[],
  previous: readonly string[],
): string[] {
  return normalizeFavoriteIds([...previous, ...current]);
}
