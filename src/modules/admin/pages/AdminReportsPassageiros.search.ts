import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca local dos reports de corridas sobre o SSOT `matchesNearbySearch`
 * (acento/caixa dobrados dos dois lados, todos os termos AND em qualquer
 * ordem entre título, descrição, ID e rótulo do tipo exibido no card).
 * Consulta vazia/só espaços não filtra; termo impesquisável (`%%%`)
 * não casa nada, nunca lista tudo.
 */
export function matchesRideReportSearch(
  report: {
    title?: string | null;
    description?: string | null;
    id?: string | null;
  },
  typeLabel: string | null | undefined,
  query: string,
): boolean {
  const searchable = [report.title, report.description, report.id, typeLabel]
    .filter(Boolean)
    .join(" ");
  return matchesNearbySearch(searchable, query);
}
