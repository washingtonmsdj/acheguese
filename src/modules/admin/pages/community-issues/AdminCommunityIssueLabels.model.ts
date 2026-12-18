import {
  ISSUE_CATEGORY_LABELS,
  ISSUE_REPORT_REASON_LABELS,
} from "@/core/community-issues/config/issueConfig";

/**
 * Labels honestos de categoria/motivo no painel admin.
 *
 * O servico faz cast da linha lida (`row.category as IssueCategory`,
 * `row.reason as IssueReportReason`), entao valor fora do contrato chega
 * em runtime. Indexar o SSOT direto rendia celula/badge em branco, como
 * se nao houvesse categoria/motivo. Aqui fora do contrato e dito, nunca
 * convertido em "Outro"/branco. Match exato, sem trim silencioso.
 */
export interface ResolvedIssueLabel {
  label: string;
  known: boolean;
}

function resolveLabel(
  labels: Record<string, string>,
  value: unknown,
  unknownPrefix: string,
): ResolvedIssueLabel {
  if (typeof value === "string" && value.trim() !== "") {
    if (Object.prototype.hasOwnProperty.call(labels, value)) {
      return { label: labels[value], known: true };
    }
    return { label: `${unknownPrefix}: ${value}`, known: false };
  }
  return { label: unknownPrefix, known: false };
}

export function resolveIssueCategoryLabel(value: unknown): ResolvedIssueLabel {
  return resolveLabel(ISSUE_CATEGORY_LABELS, value, "Categoria desconhecida");
}

export function resolveIssueReportReasonLabel(value: unknown): ResolvedIssueLabel {
  return resolveLabel(ISSUE_REPORT_REASON_LABELS, value, "Motivo desconhecido");
}
