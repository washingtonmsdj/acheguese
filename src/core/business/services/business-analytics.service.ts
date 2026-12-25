import {
  AnalyticsService,
  type AnalyticsMetrics,
} from "@/core/analytics/AnalyticsService";
import { logger } from "@/shared/utils/logger";

export type BusinessAnalyticsPeriod = "today" | "week" | "month" | "year";

export interface BusinessAnalyticsSummary {
  views: number;
  whatsappClicks: number;
  phoneClicks: number;
  routeClicks: number;
  favorites: number;
  shares: number;
  previous: {
    views: number;
    whatsappClicks: number;
    phoneClicks: number;
    routeClicks: number;
    favorites: number;
    shares: number;
  };
}

type BusinessAnalyticsCounters = Omit<BusinessAnalyticsSummary, "previous">;

/**
 * Janelas de calendário (datas locais `YYYY-MM-DD`, inclusivas nas duas
 * pontas, como o RPC de métricas diárias espera). A janela anterior termina
 * no dia imediatamente anterior ao início da atual: nenhum dia é contado
 * duas vezes e "7 dias"/"30 dias" têm exatamente 7/30 dias.
 */
export interface BusinessAnalyticsPeriodRange {
  start: string;
  end: string;
  previousStart: string;
  previousEnd: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Meio-dia UTC da data de calendário local: aritmética imune a fuso/DST. */
function localCalendarDay(reference: Date): Date {
  return new Date(
    Date.UTC(reference.getFullYear(), reference.getMonth(), reference.getDate(), 12),
  );
}

function addDays(day: Date, amount: number): Date {
  return new Date(day.getTime() + amount * DAY_MS);
}

function addMonthsClamped(day: Date, amount: number): Date {
  const target = new Date(
    Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + amount, 1, 12),
  );
  const lastDayOfTargetMonth = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12),
  ).getUTCDate();
  target.setUTCDate(Math.min(day.getUTCDate(), lastDayOfTargetMonth));
  return target;
}

function formatDay(day: Date): string {
  return day.toISOString().slice(0, 10);
}

export function getBusinessAnalyticsPeriodRange(
  period: BusinessAnalyticsPeriod,
  reference = new Date(),
): BusinessAnalyticsPeriodRange {
  const end = localCalendarDay(reference);
  let start: Date;
  let previousStart: Date;

  if (period === "year") {
    // 12 meses de calendário terminando hoje (inclusive).
    start = addDays(addMonthsClamped(end, -12), 1);
    const previousEnd = addDays(start, -1);
    previousStart = addDays(addMonthsClamped(previousEnd, -12), 1);
    return {
      start: formatDay(start),
      end: formatDay(end),
      previousStart: formatDay(previousStart),
      previousEnd: formatDay(previousEnd),
    };
  }

  const days = period === "today" ? 1 : period === "week" ? 7 : 30;
  start = addDays(end, -(days - 1));
  const previousEnd = addDays(start, -1);
  previousStart = addDays(previousEnd, -(days - 1));

  return {
    start: formatDay(start),
    end: formatDay(end),
    previousStart: formatDay(previousStart),
    previousEnd: formatDay(previousEnd),
  };
}

function percentChange(current: number, previous: number): number | null {
  if (
    !Number.isFinite(current) ||
    !Number.isFinite(previous) ||
    current < 0 ||
    previous < 0
  ) {
    return null;
  }
  // Sem base anterior a variação percentual não existe: sair de 0 para
  // qualquer valor positivo não é "+100%" — é ausência declarada (null),
  // para a tela não estimar o que promete não estimar. Zero nos dois
  // períodos é o único caso provado sem base: nada mudou, 0%.
  if (previous === 0) return current === 0 ? 0 : null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function provenCounter(value: unknown): number {
  // Contador sem prova (ausente, texto, NaN, negativo ou fracionário) não
  // pode virar número exibido: a leitura inteira falha de forma honesta e a
  // tela mostra erro, nunca zero/NaN inventado. Zero real segue provado.
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error("Não foi possível carregar as métricas agora.");
  }
  return value;
}

function toBusinessCounters(metrics: AnalyticsMetrics | null): BusinessAnalyticsCounters {
  if (!metrics) {
    // Resposta nula sem erro é ausência de prova, não "nenhuma interação".
    throw new Error("Não foi possível carregar as métricas agora.");
  }
  return {
    views: provenCounter(metrics.total_views),
    whatsappClicks: provenCounter(metrics.clicks_whatsapp),
    phoneClicks: provenCounter(metrics.clicks_phone),
    routeClicks: provenCounter(metrics.clicks_directions),
    favorites: provenCounter(metrics.favorites_added),
    shares: provenCounter(metrics.shares),
  };
}

async function getCounters(
  businessId: string,
  start: string,
  end: string,
): Promise<BusinessAnalyticsCounters> {
  const result = await AnalyticsService.getMetrics(
    "business",
    businessId,
    start,
    end,
  );

  if (result.error) {
    throw new Error(result.error);
  }

  return toBusinessCounters(result.data);
}

export function getMetricChange(
  current: number,
  previous: number,
): number | null {
  return percentChange(current, previous);
}

export async function getBusinessAnalyticsSummary(
  businessId: string,
  period: BusinessAnalyticsPeriod,
): Promise<BusinessAnalyticsSummary> {
  const { start, end, previousStart, previousEnd } =
    getBusinessAnalyticsPeriodRange(period);

  try {
    const [current, previous] = await Promise.all([
      getCounters(businessId, start, end),
      getCounters(businessId, previousStart, previousEnd),
    ]);

    return {
      ...current,
      previous,
    };
  } catch (error) {
    logger.error("[business-analytics] Failed to load canonical summary", error);
    throw error;
  }
}
