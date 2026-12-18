import type { TrustPolicyDecision } from "@/core/trust";
import { getRecordValue } from "@/shared/utils/recordLookup";
import { ACTION_LABELS, RISK_LABELS } from "./TrustEventsQueue.constants";

/**
 * Estado da fila de atenção do resumo de trust.
 *
 * O título contava TODAS as decisões (inclusive perfis confiáveis) e a
 * lista exibia só os não-confiáveis truncados em 8: "(25)" com 3 cards,
 * "(25)" com "nenhum perfil", e perfis em atenção além do corte sumiam
 * em silêncio. Aqui o total é o da fila de atenção, o truncamento é
 * dito e total inválido/inconsistente nunca vira número nem vazio.
 */
export type AttentionState =
  | { kind: "empty"; total: 0; hidden: 0 }
  | { kind: "ready"; total: number; hidden: number }
  | { kind: "inconsistent"; total: number | null; hidden: 0 };

export function deriveAttentionState(
  attentionTotal: number,
  shownCount: number,
): AttentionState {
  const totalValid =
    Number.isInteger(attentionTotal) && attentionTotal >= 0;
  const shownValid = Number.isInteger(shownCount) && shownCount >= 0;
  if (!totalValid || !shownValid || attentionTotal < shownCount) {
    return {
      kind: "inconsistent",
      total: totalValid ? attentionTotal : null,
      hidden: 0,
    };
  }
  if (attentionTotal === 0) return { kind: "empty", total: 0, hidden: 0 };
  if (shownCount === 0) {
    return { kind: "inconsistent", total: attentionTotal, hidden: 0 };
  }
  return {
    kind: "ready",
    total: attentionTotal,
    hidden: attentionTotal - shownCount,
  };
}

export function formatScore(score: number): string {
  if (!Number.isFinite(score) || score < 0 || score > 100) return "—";
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function formatCount(count: number): string {
  return Number.isInteger(count) && count >= 0 ? String(count) : "—";
}

export function formatAverageRating(rating: number | null): string {
  if (rating === null) return "-";
  if (!Number.isFinite(rating) || rating < 0 || rating > 5) return "—";
  return rating.toFixed(1);
}

export function riskLabel(
  risk: TrustPolicyDecision["risk_level"],
): string {
  return getRecordValue(RISK_LABELS, risk) ?? "Risco desconhecido";
}

export function actionLabel(
  action: TrustPolicyDecision["recommended_action"],
): string {
  return getRecordValue(ACTION_LABELS, action) ?? "Ação desconhecida";
}

export function cleanReasons(reasons: string[]): string[] {
  if (!Array.isArray(reasons)) return [];
  return [...new Set(reasons.map((r) => r?.trim()).filter(Boolean))];
}
