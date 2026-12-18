import { getLostFoundCategoryLabel } from "@/shared/validation/schemas/lostfound.schema";

/**
 * Estado vazio filtrado de Achados & Perdidos (onda 325B).
 *
 * Com filtro de tipo e/ou categoria ativo, lista vazia NÃO significa
 * "nenhum item publicado ainda" — pode haver itens fora do filtro.
 * Devolve a mensagem que nomeia o filtro (e a busca, quando presente)
 * ou `null` sem filtro de tipo/categoria, caso em que vale o vazio
 * geral/busca já tratado pela página.
 */
export interface LostFoundEmptyState {
  message: string;
  canClearFilters: true;
}

const TIPO_LABELS: Record<string, string> = {
  perdido: "perdido",
  achado: "encontrado",
};

export function resolveLostFoundEmptyState(filters: {
  tipo: string;
  categoria: string;
  search?: string;
}): LostFoundEmptyState | null {
  const tipoLabel =
    filters.tipo !== "todos" ? TIPO_LABELS[filters.tipo] : undefined;
  const hasCategoria = filters.categoria !== "todos";
  if (!tipoLabel && !hasCategoria) return null;

  const parts = ["Nenhum item"];
  if (tipoLabel) parts.push(tipoLabel);
  if (hasCategoria) {
    parts.push(
      `na categoria "${getLostFoundCategoryLabel(filters.categoria)}"`,
    );
  }
  parts.push("nesta comunidade");
  if (filters.search?.trim()) parts.push("corresponde à busca");

  return { message: `${parts.join(" ")}.`, canClearFilters: true };
}
