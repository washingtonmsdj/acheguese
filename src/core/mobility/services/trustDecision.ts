import type {
  TrustDispatchPolicy,
  TrustPolicyDecision,
  TrustRiskLevel,
} from "@/core/trust";

/**
 * Trust contract normalization for mobility broker reads (fail-closed).
 *
 * The broker rows behind offers and handoff candidates carry
 * `risk_level` / `dispatch_policy` as raw strings (`string | null` in
 * `DriverOfferBrokerRow`). Until onda26, `MobilityOfferService` turned
 * them into a trust decision with a direct `as TrustRiskLevel` /
 * `as TrustDispatchPolicy` cast: any out-of-contract string ("CRITICAL",
 * a stale alias, free text) became a typed trust decision, fed the
 * priority multiplier and was spread into offer metadata
 * (driver/passenger/customer trust fields) as if the trust engine had
 * issued it.
 *
 * This module is the single implementation of the union check (the
 * handoff candidate barrier from onda25 reuses it instead of keeping a
 * private copy of the lists): a value only survives when it is exactly
 * one of the contract literals — no trim, no case folding, no repair.
 * A trust decision only exists when BOTH sides are proven; a missing or
 * dirty side means "no proven decision" (null), the same neutral state
 * the offer service already used for absent fields — never a fabricated
 * level or policy.
 */

export type TrustDecisionView = Pick<
  TrustPolicyDecision,
  "risk_level" | "dispatch_policy"
>;

export const TRUST_RISK_LEVELS: readonly TrustRiskLevel[] = [
  "trusted",
  "watchlist",
  "restricted",
  "critical",
];

export const TRUST_DISPATCH_POLICIES: readonly TrustDispatchPolicy[] = [
  "normal",
  "limited_priority",
  "review_before_assignment",
  "block_until_admin_review",
];

export function normalizeTrustRiskLevel(value: unknown): TrustRiskLevel | null {
  return typeof value === "string" &&
    TRUST_RISK_LEVELS.includes(value as TrustRiskLevel)
    ? (value as TrustRiskLevel)
    : null;
}

export function normalizeTrustDispatchPolicy(
  value: unknown,
): TrustDispatchPolicy | null {
  return typeof value === "string" &&
    TRUST_DISPATCH_POLICIES.includes(value as TrustDispatchPolicy)
    ? (value as TrustDispatchPolicy)
    : null;
}

/**
 * The offer trust decision for a broker row: it exists only when both
 * the risk level and the dispatch policy are inside their contracts.
 */
export function resolveTrustDecisionView(
  riskLevel: unknown,
  dispatchPolicy: unknown,
): TrustDecisionView | null {
  const risk = normalizeTrustRiskLevel(riskLevel);
  const policy = normalizeTrustDispatchPolicy(dispatchPolicy);
  if (!risk || !policy) return null;
  return { risk_level: risk, dispatch_policy: policy };
}
