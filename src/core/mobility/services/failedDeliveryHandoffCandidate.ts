import type { TrustDispatchPolicy, TrustRiskLevel } from "@/core/trust";
import {
  normalizeTrustDispatchPolicy,
  normalizeTrustRiskLevel,
} from "./trustDecision";

/**
 * Failed-delivery handoff candidate normalization (fail-closed).
 *
 * `FailedDeliveryHandoffAdminService.listCandidates` consumes the same
 * available-drivers RPC as the dispatch board, but it mapped the broker
 * row straight through: a negative/NaN distance, a 99/NaN rating and any
 * arbitrary string as risk level / dispatch policy reached the admin who
 * picks the receiver of a failed delivery. A candidate only exists when
 * it has a provable profile and a finite, non-negative distance (the
 * selection criterion); rating, risk level and dispatch policy only
 * survive when they are inside their contracts — anything else is "no
 * proven value" (null), never a fabricated number or a raw string cast
 * to the trust unions.
 *
 * The handoff discovery shape is intentionally coordinate-free (G81:
 * candidate discovery must not leak driver coordinates), so — unlike
 * `normalizeAvailableDriver` — this barrier does not require a
 * coordinate pair or a last-seen timestamp.
 *
 * The risk/policy union check itself lives in `trustDecision.ts`
 * (onda26): one implementation shared with the offer service, instead
 * of the private copy of the lists this module kept in onda25.
 */

export interface FailedDeliveryHandoffCandidate {
  profileId: string;
  distanceKm: number;
  rating: number | null;
  riskLevel: TrustRiskLevel | null;
  dispatchPolicy: TrustDispatchPolicy | null;
}

export interface RawHandoffCandidateRow {
  profile_id?: unknown;
  distance_km?: unknown;
  rating?: unknown;
  risk_level?: unknown;
  dispatch_policy?: unknown;
}

/**
 * Rating for the admin candidate. The candidate contract distinguishes
 * "no proven rating" (null) from a real 0, so — unlike
 * `normalizeDriverRating`, whose readers use 0 as "no rating" — an
 * absent or out-of-contract value maps to null here instead of
 * fabricating a 0.0 reputation.
 */
function normalizeHandoffRating(value: unknown): number | null {
  if (value == null) return null;
  const parsed =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) return null;
  return parsed >= 0 && parsed <= 5 ? parsed : null;
}

export function normalizeHandoffCandidate(
  row: RawHandoffCandidateRow | null | undefined,
): FailedDeliveryHandoffCandidate | null {
  if (!row) return null;

  const profileId =
    typeof row.profile_id === "string" && row.profile_id.trim() !== ""
      ? row.profile_id.trim()
      : null;
  if (!profileId) return null;

  const distance =
    typeof row.distance_km === "string" && row.distance_km.trim() !== ""
      ? Number(row.distance_km)
      : row.distance_km;
  if (
    typeof distance !== "number" ||
    !Number.isFinite(distance) ||
    distance < 0
  ) {
    return null;
  }

  return {
    profileId,
    distanceKm: distance,
    rating: normalizeHandoffRating(row.rating),
    riskLevel: normalizeTrustRiskLevel(row.risk_level),
    dispatchPolicy: normalizeTrustDispatchPolicy(row.dispatch_policy),
  };
}

/**
 * The candidate list the admin picks from: dirty rows are dropped (never
 * repaired into invented values) and a driver never appears twice — the
 * first occurrence wins, since the RPC orders by distance.
 */
export function normalizeHandoffCandidates(
  rows: readonly RawHandoffCandidateRow[] | null | undefined,
): FailedDeliveryHandoffCandidate[] {
  if (!rows) return [];
  const seen = new Set<string>();
  const candidates: FailedDeliveryHandoffCandidate[] = [];
  for (const row of rows) {
    const candidate = normalizeHandoffCandidate(row);
    if (!candidate || seen.has(candidate.profileId)) continue;
    seen.add(candidate.profileId);
    candidates.push(candidate);
  }
  return candidates;
}
