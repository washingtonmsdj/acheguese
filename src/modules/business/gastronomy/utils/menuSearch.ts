/**
 * Busca textual do cardápio do cliente (detalhe e montador de pizza).
 * Delega ao SSOT `searchText` (onda294): sem acento/caixa, multi-termo.
 */
import {
  foldSearchText,
  matchesSearchQuery,
} from "@/shared/utils/searchText";

export function normalizeMenuSearchText(
  value: string | null | undefined,
): string {
  if (!value) return "";
  return foldSearchText(value).replace(/\s+/g, " ").trim();
}

export function matchesMenuSearch(
  searchableParts: readonly (string | null | undefined)[],
  query: string | null | undefined,
): boolean {
  return matchesSearchQuery(searchableParts.join(" "), query ?? "");
}
