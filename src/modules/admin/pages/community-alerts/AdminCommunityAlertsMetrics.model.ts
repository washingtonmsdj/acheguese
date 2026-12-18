import { ALERT_CATEGORY_LABELS } from "@/core/community/alerts/config/alertConfig";
import type { AlertCategory } from "@/core/community/alerts/domain/types";
import type {
  AlertAdminItem,
  AlertStatsSummary,
} from "./AdminCommunityAlerts.types";

/**
 * Modelo honesto das metricas de alertas comunitarios (painel admin).
 *
 * Contrato: prop ausente (undefined/null) ou campo faltante significa
 * "sem medicao" — nunca zero/vazio. Valor presente mas impossivel
 * (negativo, fracionario, subconjunto maior que o total, media divergente
 * dos contadores, categoria desconhecida, id duplicado) e leitura
 * invalida e nao pode ser exibido como medicao.
 */

export type AlertStatsState =
  | { kind: "unavailable" }
  | { kind: "invalid"; reason: string }
  | {
      kind: "ready";
      total: number;
      active: number;
      underReview: number;
      totalReports: number;
      /** null quando nao ha alertas: media sem denominador nao e 0. */
      avgReportsPerAlert: number | null;
    };

export type TopReportedState =
  | { kind: "unavailable" }
  | { kind: "invalid"; reason: string }
  | { kind: "empty" }
  | { kind: "ready"; alerts: AlertAdminItem[] };

export type CategoryStatsState =
  | { kind: "unavailable" }
  | { kind: "invalid"; reason: string }
  | { kind: "empty" }
  | {
      kind: "ready";
      entries: Array<{ category: AlertCategory; label: string; count: number }>;
    };

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isKnownCategory(value: unknown): value is AlertCategory {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(ALERT_CATEGORY_LABELS, value)
  );
}

export function resolveAlertStatsState(
  stats: Partial<AlertStatsSummary> | null | undefined,
): AlertStatsState {
  if (!stats) return { kind: "unavailable" };

  const { total, active, underReview, totalReports, avgReportsPerAlert } = stats;
  if (
    total === undefined ||
    active === undefined ||
    underReview === undefined ||
    totalReports === undefined ||
    avgReportsPerAlert === undefined
  ) {
    return { kind: "unavailable" };
  }

  if (
    !isCount(total) ||
    !isCount(active) ||
    !isCount(underReview) ||
    !isCount(totalReports)
  ) {
    return { kind: "invalid", reason: "Contadores de alertas invalidos." };
  }
  if (active > total || underReview > total) {
    return {
      kind: "invalid",
      reason: "Subconjunto de alertas maior que o total.",
    };
  }
  if (total === 0 && totalReports > 0) {
    return {
      kind: "invalid",
      reason: "Reports sem nenhum alerta correspondente.",
    };
  }
  if (
    typeof avgReportsPerAlert !== "number" ||
    !Number.isFinite(avgReportsPerAlert) ||
    avgReportsPerAlert < 0
  ) {
    return { kind: "invalid", reason: "Media de reports invalida." };
  }

  // Media e derivada dos contadores (SSOT); a recebida so confere.
  const computedAvg =
    total > 0 ? Math.round((totalReports / total) * 10) / 10 : null;
  const expectedAvg = computedAvg ?? 0;
  if (Math.abs(avgReportsPerAlert - expectedAvg) > 0.05) {
    return {
      kind: "invalid",
      reason: "Media de reports divergente dos contadores.",
    };
  }

  return {
    kind: "ready",
    total,
    active,
    underReview,
    totalReports,
    avgReportsPerAlert: computedAvg,
  };
}

export function resolveTopReportedState(
  topReported: AlertAdminItem[] | null | undefined,
): TopReportedState {
  if (!topReported) return { kind: "unavailable" };
  if (!Array.isArray(topReported)) {
    return { kind: "invalid", reason: "Lista de alertas reportados invalida." };
  }
  if (topReported.length === 0) return { kind: "empty" };

  const seen = new Set<string>();
  for (const alert of topReported) {
    if (!alert || typeof alert.id !== "string" || alert.id.trim() === "") {
      return { kind: "invalid", reason: "Alerta reportado sem identificador." };
    }
    if (seen.has(alert.id)) {
      return { kind: "invalid", reason: "Alerta reportado duplicado." };
    }
    seen.add(alert.id);
    if (!isKnownCategory(alert.category)) {
      return { kind: "invalid", reason: "Categoria de alerta desconhecida." };
    }
    // A fonte so lista alertas com report_count > 0.
    if (!isCount(alert.report_count) || alert.report_count === 0) {
      return { kind: "invalid", reason: "Contagem de reports invalida." };
    }
  }

  // Ranking exibido (#1, #2, ...) e derivado da ordenacao real, sem
  // mutar a entrada; empate mantem a ordem recebida (sort estavel).
  const alerts = [...topReported].sort(
    (first, second) => second.report_count - first.report_count,
  );
  return { kind: "ready", alerts };
}

export function resolveCategoryStatsState(
  categoryStats:
    | Partial<Record<AlertCategory, number>>
    | null
    | undefined,
): CategoryStatsState {
  if (!categoryStats) return { kind: "unavailable" };
  if (typeof categoryStats !== "object" || Array.isArray(categoryStats)) {
    return { kind: "invalid", reason: "Estatisticas por categoria invalidas." };
  }

  const rawEntries = Object.entries(categoryStats);
  if (rawEntries.length === 0) return { kind: "empty" };

  const entries: Array<{
    category: AlertCategory;
    label: string;
    count: number;
  }> = [];
  for (const [category, count] of rawEntries) {
    if (!isKnownCategory(category)) {
      return { kind: "invalid", reason: "Categoria de alerta desconhecida." };
    }
    if (!isCount(count)) {
      return {
        kind: "invalid",
        reason: "Contagem por categoria invalida.",
      };
    }
    entries.push({
      category,
      label: ALERT_CATEGORY_LABELS[category],
      count,
    });
  }

  entries.sort(
    (first, second) =>
      second.count - first.count || first.label.localeCompare(second.label),
  );
  return { kind: "ready", entries };
}
