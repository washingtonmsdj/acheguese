/**
 * SSOT do histórico de busca persistido no navegador.
 *
 * O histórico é dado pessoal do aparelho: cada termo carrega `savedAt`,
 * expira após {@link SEARCH_HISTORY_TTL_MS} e é apagado por inteiro no
 * logout ({@link clearAllSearchHistory}, chamado pela fronteira de
 * sign-out) para o próximo usuário do mesmo aparelho não herdar as
 * buscas de quem saiu. Formato sem `savedAt` (array de strings) não tem
 * dono nem data comprováveis: é descartado e removido, nunca exibido.
 */
import type { SearchHistoryScope } from "@/core/search/contracts";
import { logger } from "@/shared/utils/logger";
import { sanitizeForILike } from "@/shared/utils/sqlSanitization";

export const SEARCH_HISTORY_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SEARCH_HISTORY_MAX_TERMS = 10;
const SEARCH_HISTORY_KEY_PREFIX = "search_history";

interface SearchHistoryEntry {
  term: string;
  savedAt: number;
}

function historyStorageKey(scope: SearchHistoryScope): string {
  return scope === "global"
    ? SEARCH_HISTORY_KEY_PREFIX
    : `${SEARCH_HISTORY_KEY_PREFIX}:${scope}`;
}

/** Chave de dedupe do histórico: caixa, acento e espaço não duplicam termo. */
function historyDedupeKey(term: string): string {
  return term
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function isHistoryEntry(value: unknown): value is SearchHistoryEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<SearchHistoryEntry>;
  return (
    typeof entry.term === "string" &&
    typeof entry.savedAt === "number" &&
    Number.isFinite(entry.savedAt)
  );
}

function readEntries(scope: SearchHistoryScope, now: number): SearchHistoryEntry[] {
  const key = historyStorageKey(scope);
  const stored = localStorage.getItem(key);
  if (!stored) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    localStorage.removeItem(key);
    return [];
  }
  if (!Array.isArray(parsed)) {
    localStorage.removeItem(key);
    return [];
  }

  const seen = new Set<string>();
  const entries: SearchHistoryEntry[] = [];
  let dropped = false;
  for (const item of parsed) {
    if (!isHistoryEntry(item)) {
      // Sem savedAt não há como provar idade/dono: fora, sem legado.
      dropped = true;
      continue;
    }
    const term = item.term.trim().replace(/\s+/g, " ");
    const age = now - item.savedAt;
    // Termo impesquisável ("%%%", "___") o SSOT reduz a "": nenhum bucket
    // pode casá-lo, não vira "busca recente" (333B).
    if (
      term.length < 2 ||
      !sanitizeForILike(term) ||
      age < 0 ||
      age > SEARCH_HISTORY_TTL_MS
    ) {
      dropped = true;
      continue;
    }
    const dedupeKey = historyDedupeKey(term);
    if (seen.has(dedupeKey)) {
      dropped = true;
      continue;
    }
    seen.add(dedupeKey);
    entries.push({ term, savedAt: item.savedAt });
    if (entries.length >= SEARCH_HISTORY_MAX_TERMS) break;
  }
  if (dropped) {
    // Persiste a poda: expirado/legado não ressuscita na próxima leitura.
    if (entries.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(entries));
  }
  return entries;
}

export function getSearchHistory(
  scope: SearchHistoryScope = "global",
  now: number = Date.now(),
): string[] {
  try {
    return readEntries(scope, now).map((entry) => entry.term);
  } catch (error) {
    logger.warn("Failed to read search history:", error);
    return [];
  }
}

export function saveSearchHistory(
  query: string,
  scope: SearchHistoryScope = "global",
  now: number = Date.now(),
): void {
  try {
    const term = query.trim().replace(/\s+/g, " ");
    if (term.length < 2 || !sanitizeForILike(term)) return;
    const dedupeKey = historyDedupeKey(term);
    const entries = [
      { term, savedAt: now },
      ...readEntries(scope, now).filter(
        (entry) => historyDedupeKey(entry.term) !== dedupeKey,
      ),
    ].slice(0, SEARCH_HISTORY_MAX_TERMS);
    localStorage.setItem(historyStorageKey(scope), JSON.stringify(entries));
  } catch (error) {
    logger.warn("Failed to save search history:", error);
  }
}

export function clearSearchHistory(
  scope: SearchHistoryScope = "global",
): void {
  try {
    localStorage.removeItem(historyStorageKey(scope));
  } catch (error) {
    logger.warn("Failed to clear search history:", error);
  }
}

/** Apaga o histórico de TODOS os escopos (global, community:*, territory:*). */
export function clearAllSearchHistory(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (
        key === SEARCH_HISTORY_KEY_PREFIX ||
        key?.startsWith(`${SEARCH_HISTORY_KEY_PREFIX}:`)
      ) {
        keys.push(key);
      }
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch (error) {
    logger.warn("Failed to clear all search history:", error);
  }
}
