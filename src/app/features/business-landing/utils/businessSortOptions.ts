import type { BusinessSortOption } from "../sections/types";

/**
 * Fonte única das ordenações oferecidas na listagem pública de empresas.
 *
 * "Mais próximas" (distance) NÃO entra: nenhum produtor da landing preenche
 * `distanceMeters`/`distance` (normalizeRealBusinessEntry grava "N/A"), então
 * ordenar por distância era sucesso falso — a ordem não mudava, mas a UI
 * afirmava proximidade. Só volta quando houver distância provada por empresa.
 */
export const BUSINESS_SORT_OPTIONS: readonly {
  value: BusinessSortOption;
  label: string;
}[] = [
  { value: "relevance", label: "Mais úteis no bairro" },
  { value: "recommendations", label: "Mais recomendadas" },
  { value: "rating", label: "Melhor avaliadas" },
  { value: "recent", label: "Mais recentes" },
];

export function isBusinessSortOption(
  value: string,
): value is BusinessSortOption {
  return BUSINESS_SORT_OPTIONS.some((option) => option.value === value);
}
