/**
 * Modelo honesto dos cards de métricas de AdminClassificados.
 *
 * Erro, leitura ainda não feita (a query de vendedores só roda na aba
 * "Vendedores") ou contagem impossível nunca viram 0: o card mostra "--"
 * com o motivo. Zero só aparece quando a leitura concluiu e mediu zero.
 */

export interface AdminClassifiedsMetricCard {
  readonly value: string | number;
  readonly subtitle: string;
  readonly loading: boolean;
}

export interface AdminClassifiedsMetricQuery<T> {
  readonly data: T | null | undefined;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly isFetched: boolean;
}

interface ClassifiedsStatsLike {
  readonly total: number;
  readonly active: number;
  readonly pending: number;
}

interface CategoryCoverageLike {
  readonly totalCategories: number;
  readonly activeCategories: number;
  readonly totalSubcategories: number;
}

interface SellerCoverageLike {
  readonly totalSellers: number;
  readonly sellersWithActiveAds: number;
}

const UNKNOWN = "--";

function isCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

function unknownCard(subtitle: string): AdminClassifiedsMetricCard {
  return { value: UNKNOWN, subtitle, loading: false };
}

function loadingCard(): AdminClassifiedsMetricCard {
  return { value: UNKNOWN, subtitle: "Carregando leitura", loading: true };
}

function staleSuffix(isError: boolean): string {
  return isError ? " · última leitura (atualização falhou)" : "";
}

export function deriveAdminClassifiedsMetricCards(input: {
  readonly stats: AdminClassifiedsMetricQuery<ClassifiedsStatsLike>;
  readonly categories: AdminClassifiedsMetricQuery<CategoryCoverageLike>;
  readonly sellers: AdminClassifiedsMetricQuery<SellerCoverageLike>;
}): {
  readonly totalAds: AdminClassifiedsMetricCard;
  readonly categories: AdminClassifiedsMetricCard;
  readonly sellers: AdminClassifiedsMetricCard;
} {
  const { stats, categories, sellers } = input;

  let totalAds: AdminClassifiedsMetricCard;
  if (!stats.data) {
    totalAds = stats.isLoading
      ? loadingCard()
      : stats.isError
        ? unknownCard("Falha ao carregar esta leitura")
        : unknownCard("Leitura ainda não concluída");
  } else if (
    !isCount(stats.data.total) ||
    !isCount(stats.data.active) ||
    !isCount(stats.data.pending) ||
    stats.data.active + stats.data.pending > stats.data.total
  ) {
    totalAds = unknownCard("Leitura inconsistente — recarregue");
  } else {
    totalAds = {
      value: stats.data.total,
      subtitle:
        `${stats.data.active} ativos · ${stats.data.pending} pendentes` +
        staleSuffix(stats.isError),
      loading: false,
    };
  }

  let categoriesCard: AdminClassifiedsMetricCard;
  if (!categories.data) {
    categoriesCard = categories.isLoading
      ? loadingCard()
      : categories.isError
        ? unknownCard("Falha ao carregar esta leitura")
        : unknownCard("Leitura ainda não concluída");
  } else if (
    !isCount(categories.data.totalCategories) ||
    !isCount(categories.data.activeCategories) ||
    !isCount(categories.data.totalSubcategories) ||
    categories.data.activeCategories > categories.data.totalCategories
  ) {
    categoriesCard = unknownCard("Leitura inconsistente — recarregue");
  } else {
    categoriesCard = {
      value: `${categories.data.activeCategories}/${categories.data.totalCategories}`,
      subtitle:
        `${categories.data.totalSubcategories} subcategorias` +
        staleSuffix(categories.isError),
      loading: false,
    };
  }

  let sellersCard: AdminClassifiedsMetricCard;
  if (!sellers.data) {
    sellersCard = sellers.isLoading
      ? loadingCard()
      : sellers.isError
        ? unknownCard("Falha ao carregar esta leitura")
        : sellers.isFetched
          ? unknownCard("Leitura ainda não concluída")
          : unknownCard("Consolidado ao abrir a aba Vendedores");
  } else if (
    !isCount(sellers.data.totalSellers) ||
    !isCount(sellers.data.sellersWithActiveAds) ||
    sellers.data.sellersWithActiveAds > sellers.data.totalSellers
  ) {
    sellersCard = unknownCard("Leitura inconsistente — recarregue");
  } else {
    sellersCard = {
      value: sellers.data.totalSellers,
      subtitle:
        `${sellers.data.sellersWithActiveAds} com anúncios ativos` +
        staleSuffix(sellers.isError),
      loading: false,
    };
  }

  return { totalAds, categories: categoriesCard, sellers: sellersCard };
}
