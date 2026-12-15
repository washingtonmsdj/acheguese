/**
 * alertReportWriteGate — portão de escrita da denúncia de alerta
 * (onda 23)
 *
 * Juiz único do que AlertModerationService.reportAlert grava em
 * community_alert_reports. O contrato é o que o próprio sistema já
 * declara, em três lugares que concordam:
 * - o tipo do domínio (AlertReportReason, 7 valores);
 * - o schema do formulário de alertas (VALID_REPORT_REASONS em
 *   alertSchema, os mesmos 7);
 * - os rótulos do config (ALERT_REPORT_REASON_LABELS, os mesmos 7).
 * E o alert_id é a coluna UUID da tabela: malformado só morria no
 * erro cru do Postgres (22P02). A elegibilidade (alerta ativo, não
 * ser o próprio autor, residência verificada, anti-flood) é do
 * trigger guard_community_alert_report_write (20260713131000) e
 * segue no banco — o portão julga a forma, não a elegibilidade.
 * Sem este portão, quem chama o serviço direto gravava motivo fora
 * do conjunto (que nenhuma fila de moderação casa) e id inválido.
 */

import type { AlertReportReason } from "./domain/types";
import { isValidUUID } from "@/shared/utils/validation";

export const ALERT_REPORT_REASONS = [
  "false_alert",
  "promotes_crime",
  "identifies_person",
  "monitors_operation",
  "hate_speech",
  "spam",
  "other",
] as const satisfies readonly AlertReportReason[];

const ALERT_REPORT_REASON_SET: ReadonlySet<string> = new Set(
  ALERT_REPORT_REASONS,
);

export function assertValidAlertReportId(raw: unknown): string {
  if (typeof raw !== "string" || !isValidUUID(raw)) {
    throw new Error("Alerta da denúncia é obrigatório.");
  }
  return raw;
}

export function assertValidAlertReportReason(
  raw: unknown,
): AlertReportReason {
  if (typeof raw !== "string" || !ALERT_REPORT_REASON_SET.has(raw)) {
    throw new Error("Motivo da denúncia inválido.");
  }
  return raw as AlertReportReason;
}
