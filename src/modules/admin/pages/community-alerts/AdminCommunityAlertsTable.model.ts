import {
  ALERT_CATEGORY_LABELS,
  type AlertCategory,
} from "@/core/community/alerts";
import { getRecordValue } from "@/shared/utils/recordLookup";
import type { AlertAdminItem } from "./AdminCommunityAlerts.types";

export interface AlertsPageData {
  data?: AlertAdminItem[];
  page: number;
  totalPages: number;
}

export type AlertsTableState =
  | { kind: "loading" }
  | { kind: "no-reading" }
  | { kind: "empty" }
  | { kind: "ready"; rows: AlertAdminItem[] };

/** Sem leitura (erro/sem dados) nunca vira "vazio": são estados distintos. */
export function deriveAlertsTableState(
  alertsData: AlertsPageData | undefined,
  isLoading: boolean,
): AlertsTableState {
  if (isLoading) return { kind: "loading" };
  if (!alertsData || !Array.isArray(alertsData.data)) {
    return { kind: "no-reading" };
  }
  if (alertsData.data.length === 0) return { kind: "empty" };
  return { kind: "ready", rows: alertsData.data };
}

export function alertCategoryLabel(category: AlertCategory): string {
  return (
    getRecordValue(ALERT_CATEGORY_LABELS, category) ??
    "Categoria desconhecida"
  );
}

/** Contagem só é fato se for inteiro >= 0; NaN/negativo/fração não viram 0. */
export function alertReportCount(reportCount: number): number | null {
  return Number.isInteger(reportCount) && reportCount >= 0
    ? reportCount
    : null;
}

/** Data inválida/vazia não pode derrubar a página nem virar "Invalid Date". */
export function alertCreatedAt(createdAt: string): Date | null {
  if (typeof createdAt !== "string" || !createdAt.trim()) return null;
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function alertLocationLabel(alert: AlertAdminItem): {
  primary: string;
  secondary: string | null;
} {
  const neighborhood =
    typeof alert.neighborhood_display === "string"
      ? alert.neighborhood_display.trim()
      : "";
  const city = typeof alert.city === "string" ? alert.city.trim() : "";
  if (neighborhood) return { primary: neighborhood, secondary: city || null };
  if (city) return { primary: city, secondary: null };
  return { primary: "Localização desconhecida", secondary: null };
}

export function alertDescriptionLabel(alert: AlertAdminItem): string {
  return typeof alert.description === "string" && alert.description.trim()
    ? alert.description
    : "Sem descrição";
}

export interface AlertsPagination {
  currentPage: number;
  totalPages: number;
  canPrevious: boolean;
  canNext: boolean;
}

function validPage(value: number): number | null {
  return Number.isInteger(value) && value >= 1 ? value : null;
}

/**
 * Paginação só existe com total válido; navegar fora do intervalo
 * (página 0, além da última) fica bloqueado, sem página inventada.
 */
export function deriveAlertsPagination(
  alertsData: AlertsPageData | undefined,
  requestedPage: number,
): AlertsPagination | null {
  if (!alertsData) return null;
  const totalPages = validPage(alertsData.totalPages);
  if (totalPages === null || totalPages <= 1) return null;
  const currentPage =
    validPage(alertsData.page) ?? validPage(requestedPage) ?? 1;
  return {
    currentPage,
    totalPages,
    canPrevious: currentPage > 1,
    canNext: currentPage < totalPages,
  };
}
