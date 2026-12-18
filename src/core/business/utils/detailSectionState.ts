/**
 * Estado de secao secundaria do detalhe publico (produtos, relacionadas).
 *
 * Erro de leitura nao equivale a secao vazia: sem itens e com erro, a
 * secao mostra falha + retry; "catalogo em atualizacao"/secao oculta so
 * valem para vazio genuino confirmado. Com itens (dado ja carregado),
 * o conteudo vence mesmo se um refetch falhar.
 */
export type DetailSectionState = "content" | "error" | "empty";

export function resolveDetailSectionState(input: {
  itemCount: number;
  hasError: boolean;
}): DetailSectionState {
  if (input.itemCount > 0) return "content";
  return input.hasError ? "error" : "empty";
}
