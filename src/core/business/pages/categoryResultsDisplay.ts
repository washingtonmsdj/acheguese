/**
 * Display dos resultados da listagem pública por categoria.
 *
 * A lista carregada é uma ou mais páginas do servidor (pageSize 12)
 * filtradas no cliente: enquanto houver próxima página, a contagem é
 * parcial ("N+ até aqui") e um vazio filtrado não prova ausência —
 * pode haver match na página seguinte. Erro e leitura ainda sem dado
 * (território resolvendo, query desabilitada) nunca viram "0".
 */
export interface CategoryResultsDisplayInput {
  isLoading: boolean;
  isError: boolean;
  filteredCount: number;
  /** `undefined` = ainda sem página lida (desconhecido, não é fim). */
  hasNextPage: boolean | undefined;
  hasActiveFilters: boolean;
}

export interface CategoryResultsDisplay {
  countLabel: string;
  /** `partial`: vazio só entre as carregadas; `proven`: ausência provada. */
  emptyKind: "none" | "partial" | "proven";
  /** `all`: viu todas as empresas; `filtered`: só as do filtro/busca. */
  endLabelKind: "none" | "all" | "filtered";
  /** Sem dado e sem erro: tratar como carregando, nunca como vazio. */
  isUnknown: boolean;
}

export function resolveCategoryResultsDisplay(
  input: CategoryResultsDisplayInput,
): CategoryResultsDisplay {
  const { isLoading, isError, hasNextPage, hasActiveFilters } = input;
  const filteredCount =
    Number.isFinite(input.filteredCount) && input.filteredCount > 0
      ? Math.floor(input.filteredCount)
      : 0;

  if (isError) {
    return {
      countLabel: "Resultados indisponíveis",
      emptyKind: "none",
      endLabelKind: "none",
      isUnknown: false,
    };
  }

  if (isLoading || hasNextPage === undefined) {
    return {
      countLabel: "Carregando...",
      emptyKind: "none",
      endLabelKind: "none",
      isUnknown: !isLoading,
    };
  }

  const filterSuffix = hasActiveFilters ? " com os filtros aplicados" : "";

  if (hasNextPage) {
    return {
      countLabel:
        filteredCount === 0
          ? `Nenhum resultado até aqui${filterSuffix}`
          : `${filteredCount}+ ${filteredCount === 1 ? "resultado" : "resultados"} até aqui${filterSuffix}`,
      emptyKind: filteredCount === 0 ? "partial" : "none",
      endLabelKind: "none",
      isUnknown: false,
    };
  }

  return {
    countLabel: `${filteredCount} ${filteredCount === 1 ? "resultado" : "resultados"}${filterSuffix}`,
    emptyKind: filteredCount === 0 ? "proven" : "none",
    endLabelKind:
      filteredCount === 0 ? "none" : hasActiveFilters ? "filtered" : "all",
    isUnknown: false,
  };
}
