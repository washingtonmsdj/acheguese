/**
 * Driver rating read normalization (fail-closed).
 *
 * The write path already enforces 0–5 (mobilitySchemas), but the reads
 * trusted whatever the row/view carried: `rating ?? 0` let 99, negatives
 * and NaN through as a real reputation. A value is only a rating when it
 * is finite and inside [0, 5]; anything else is "no rating" = 0 — the
 * convention the driver reads already use for a driver with no ratings
 * (never a fabricated 5.0, and never a clamped 99 pretending to be 5).
 */
export function normalizeDriverRating(value: unknown): number {
  const parsed =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) return 0;
  return parsed >= 0 && parsed <= 5 ? parsed : 0;
}
