/**
 * Modelo puro da AdminFiltersBar (onda 327A).
 *
 * Defeito corrigido: as opções de alguns painéis são dinâmicas (tipos de
 * notificação vindos das stats, categorias de classificados). Se o valor
 * selecionado some da lista (stats recarregam/falham, categoria removida),
 * o Select do Radix não tem item correspondente e o trigger volta a mostrar
 * o placeholder "Todos ..." — mas a consulta continua filtrada pelo valor
 * antigo: filtro ativo invisível, lista vazia sem explicação.
 *
 * Além disso, opção com value "" faz o Radix lançar erro em runtime
 * (SelectItem proíbe value vazio) e value "__all__" colide com o sentinela
 * interno do "Todos", limpando o filtro ao ser selecionado.
 */

export const ADMIN_FILTER_ALL_VALUE = "__all__";

export interface AdminFilterChoice {
  label: string;
  value: string;
}

export interface AdminFilterDefinition {
  label: string;
  value: string;
  placeholder?: string;
  options: AdminFilterChoice[];
}

/** Remove filtros duplicados (mesma chave) ou sem chave utilizável. */
export function resolveAdminFilters(
  filters: readonly AdminFilterDefinition[],
): AdminFilterDefinition[] {
  const seen = new Set<string>();
  const resolved: AdminFilterDefinition[] = [];
  for (const filter of filters) {
    if (!filter.value || seen.has(filter.value)) continue;
    seen.add(filter.value);
    resolved.push(filter);
  }
  return resolved;
}

/**
 * Opções renderizáveis para um filtro: sem value vazio/sentinela, sem
 * duplicadas e — se o valor atual não está na lista — com uma opção
 * sintética que torna o filtro ativo visível (e limpável via "Todos"),
 * em vez de fingir que nenhum filtro está aplicado.
 */
export function resolveAdminFilterOptions(
  options: readonly AdminFilterChoice[],
  currentValue: string,
): AdminFilterChoice[] {
  const seen = new Set<string>();
  const resolved: AdminFilterChoice[] = [];
  for (const option of options) {
    if (!option.value || option.value === ADMIN_FILTER_ALL_VALUE) continue;
    if (seen.has(option.value)) continue;
    seen.add(option.value);
    resolved.push(option);
  }

  if (
    currentValue &&
    currentValue !== ADMIN_FILTER_ALL_VALUE &&
    !seen.has(currentValue)
  ) {
    resolved.push({
      label: `${currentValue} (fora da lista atual)`,
      value: currentValue,
    });
  }

  return resolved;
}
