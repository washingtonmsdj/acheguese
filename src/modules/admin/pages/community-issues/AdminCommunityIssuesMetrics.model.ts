import { ISSUE_CATEGORY_LABELS } from "@/core/community-issues/config/issueConfig";
import type { IssueCategory } from "@/core/community-issues/domain/types";
import type {
  IssueAdminItem,
  IssueResolutionRate,
  IssueStatsSummary,
} from "./AdminCommunityIssues.types";

/**
 * Modelo puro das métricas de Community Issues do Admin.
 * Ausência de leitura nunca vira zero; valor impossível nunca vira medição.
 */

export type IssueStatsState =
  | { kind: "unavailable" }
  | { kind: "invalid"; reason: string }
  | { kind: "ready"; stats: IssueStatsSummary };

export type ResolutionRateState =
  | { kind: "unavailable" }
  | { kind: "invalid"; reason: string }
  | { kind: "empty"; total: 0; resolved: 0 }
  | { kind: "ready"; rate: number; resolved: number; total: number };

export type TopSupportedState =
  | { kind: "unavailable" }
  | { kind: "invalid"; reason: string }
  | { kind: "empty" }
  | { kind: "ready"; issues: Array<IssueAdminItem & { support_count: number }> };

export type CategoryStatsState =
  | { kind: "unavailable" }
  | { kind: "invalid"; reason: string }
  | { kind: "empty" }
  | {
      kind: "ready";
      entries: Array<{ category: IssueCategory; label: string; count: number }>;
    };

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

const STAT_FIELDS = [
  "total",
  "aberto",
  "em_andamento",
  "resolvido",
  "underReview",
] as const;

export function resolveIssueStatsState(
  stats: Partial<IssueStatsSummary> | undefined,
): IssueStatsState {
  if (!stats || STAT_FIELDS.some((field) => stats[field] === undefined)) {
    return { kind: "unavailable" };
  }
  for (const field of STAT_FIELDS) {
    if (!isCount(stats[field])) {
      return { kind: "invalid", reason: `Contador "${field}" invalido.` };
    }
  }
  const complete = stats as IssueStatsSummary;
  // underReview se sobrepoe aos status; os demais baldes sao subconjuntos
  // disjuntos do total (em_analise/rejeitado nao aparecem nos cards).
  if (
    complete.aberto > complete.total ||
    complete.em_andamento > complete.total ||
    complete.resolvido > complete.total ||
    complete.underReview > complete.total ||
    complete.aberto + complete.em_andamento + complete.resolvido >
      complete.total
  ) {
    return {
      kind: "invalid",
      reason: "Baldes de status excedem o total de issues.",
    };
  }
  return { kind: "ready", stats: complete };
}

export function resolveResolutionRateState(
  resolutionRate: Partial<IssueResolutionRate> | undefined,
): ResolutionRateState {
  if (
    !resolutionRate ||
    resolutionRate.rate === undefined ||
    resolutionRate.resolved === undefined ||
    resolutionRate.total === undefined
  ) {
    return { kind: "unavailable" };
  }
  const { rate, resolved, total } = resolutionRate;
  if (!isCount(resolved) || !isCount(total) || resolved > total) {
    return { kind: "invalid", reason: "Resolvidos/total inconsistentes." };
  }
  if (total === 0) {
    // Sem denominador nao existe taxa: 0% seria numero inventado.
    return rate === 0
      ? { kind: "empty", total: 0, resolved: 0 }
      : { kind: "invalid", reason: "Taxa sem denominador." };
  }
  // SSOT: a taxa e derivada dos contadores; a recebida so confere.
  const derived = Math.round((resolved / total) * 100);
  if (rate !== derived) {
    return {
      kind: "invalid",
      reason: "Taxa diverge dos contadores de resolvidos/total.",
    };
  }
  return { kind: "ready", rate: derived, resolved, total };
}

export function resolveTopSupportedState(
  topSupported: IssueAdminItem[] | undefined,
): TopSupportedState {
  if (!topSupported) return { kind: "unavailable" };
  if (topSupported.length === 0) return { kind: "empty" };
  const seen = new Set<string>();
  for (const issue of topSupported) {
    if (!issue.id || seen.has(issue.id)) {
      return { kind: "invalid", reason: "Issue duplicada ou sem id no ranking." };
    }
    seen.add(issue.id);
    if (!isCount(issue.support_count) || issue.support_count === 0) {
      return {
        kind: "invalid",
        reason: "Contagem de apoios invalida no ranking.",
      };
    }
    if (!issue.title?.trim()) {
      return { kind: "invalid", reason: "Issue sem titulo no ranking." };
    }
  }
  const issues = [...topSupported].sort(
    (a, b) => (b.support_count ?? 0) - (a.support_count ?? 0),
  ) as Array<IssueAdminItem & { support_count: number }>;
  return { kind: "ready", issues };
}

export function resolveCategoryStatsState(
  categoryStats: Partial<Record<IssueCategory, number>> | undefined,
): CategoryStatsState {
  if (!categoryStats) return { kind: "unavailable" };
  const raw = Object.entries(categoryStats);
  if (raw.length === 0) return { kind: "empty" };
  const entries: Array<{ category: IssueCategory; label: string; count: number }> =
    [];
  for (const [category, count] of raw) {
    const label = ISSUE_CATEGORY_LABELS[category as IssueCategory];
    if (!label) {
      return { kind: "invalid", reason: `Categoria desconhecida: ${category}.` };
    }
    if (!isCount(count)) {
      return { kind: "invalid", reason: `Contador invalido em ${label}.` };
    }
    entries.push({ category: category as IssueCategory, label, count });
  }
  entries.sort((a, b) => b.count - a.count);
  return { kind: "ready", entries };
}
