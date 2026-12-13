/**
 * issueReportWriteGate — portão de escrita da denúncia de demanda
 * (onda 23)
 *
 * Juiz único do que CommunityIssueService.reportIssue grava em
 * community_issue_reports. O contrato é o que o próprio sistema já
 * declara, em dois lugares que concordam:
 * - o tipo do domínio (IssueReportReason, 5 valores);
 * - o trigger vigente do banco (20260713133000,
 *   guard_community_issue_report): NEW.reason NOT IN
 *   ('duplicate','false_report','inappropriate_content','spam',
 *   'other') levanta 'invalid_community_issue_report_reason'
 *   (22023, em inglês, exibido cru).
 * E o issue_id é a coluna UUID da tabela: malformado só morria no
 * erro cru do Postgres (22P02). A elegibilidade (demanda ativa, não
 * ser o próprio autor, residência verificada, anti-flood) é do
 * trigger e segue no banco — o portão julga a forma.
 * Sem este portão, quem chama o serviço direto só descobria o
 * motivo fora do conjunto pelo erro codificado do banco.
 */

import type { IssueReportReason } from "./domain/types";

export const ISSUE_REPORT_REASONS = [
  "duplicate",
  "false_report",
  "inappropriate_content",
  "spam",
  "other",
] as const satisfies readonly IssueReportReason[];

const ISSUE_REPORT_REASON_SET: ReadonlySet<string> = new Set(
  ISSUE_REPORT_REASONS,
);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertValidIssueReportId(raw: unknown): string {
  if (typeof raw !== "string" || !UUID_PATTERN.test(raw)) {
    throw new Error("Demanda da denúncia é obrigatória.");
  }
  return raw;
}

export function assertValidIssueReportReason(
  raw: unknown,
): IssueReportReason {
  if (typeof raw !== "string" || !ISSUE_REPORT_REASON_SET.has(raw)) {
    throw new Error("Motivo da denúncia inválido.");
  }
  return raw as IssueReportReason;
}
