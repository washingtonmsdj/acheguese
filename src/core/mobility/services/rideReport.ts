import { normalizeCoordinatePair } from "./coordinatePair";

/**
 * Ride report read normalization (fail-closed).
 *
 * `RideReportsService` mapped stored rows with raw casts (`as ReportStatus`,
 * `as ReportSeverity`, ...): any string in the row became an official enum.
 * A report with an off-contract status rendered an empty badge in the admin
 * moderation queue and matched none of the status action buttons (stuck
 * forever, neither actionable nor resolved), an off-contract severity was
 * upper-cased and displayed raw, off-contract coordinates (999, NaN, half
 * pair) flowed through as a real location, and the stats counted dirty rows
 * in `total` but in no bucket (total != sum of buckets).
 *
 * A field is only an enum when it is the exact literal of the contract (the
 * same sets the `ride_reports` CHECKs declare). A row whose status, severity,
 * report type or reporter type is not proven does not enter the moderation
 * surface at all (null), exactly like the other fail-closed read barriers of
 * this module. Coordinates are a pair or nothing (see coordinatePair.ts);
 * evidence is a list of proven non-empty strings or absence.
 */

export type ReporterType = "passenger" | "driver" | "admin";

export type ReportType =
  | "safety_concern"
  | "driver_behavior"
  | "passenger_behavior"
  | "route_issue"
  | "payment_issue"
  | "vehicle_condition"
  | "cancellation_abuse"
  | "fraud_suspicion"
  | "other";

export type ReportSeverity = "low" | "medium" | "high" | "critical";

export type ReportStatus = "pending" | "under_review" | "resolved" | "dismissed";

const REPORTER_TYPES: readonly string[] = ["passenger", "driver", "admin"];

const REPORT_TYPES: readonly string[] = [
  "safety_concern",
  "driver_behavior",
  "passenger_behavior",
  "route_issue",
  "payment_issue",
  "vehicle_condition",
  "cancellation_abuse",
  "fraud_suspicion",
  "other",
];

const REPORT_SEVERITIES: readonly string[] = ["low", "medium", "high", "critical"];

const REPORT_STATUSES: readonly string[] = [
  "pending",
  "under_review",
  "resolved",
  "dismissed",
];

export function normalizeReporterType(value: unknown): ReporterType | null {
  return typeof value === "string" && REPORTER_TYPES.includes(value)
    ? (value as ReporterType)
    : null;
}

export function normalizeReportType(value: unknown): ReportType | null {
  return typeof value === "string" && REPORT_TYPES.includes(value)
    ? (value as ReportType)
    : null;
}

export function normalizeReportSeverity(value: unknown): ReportSeverity | null {
  return typeof value === "string" && REPORT_SEVERITIES.includes(value)
    ? (value as ReportSeverity)
    : null;
}

export function normalizeReportStatus(value: unknown): ReportStatus | null {
  return typeof value === "string" && REPORT_STATUSES.includes(value)
    ? (value as ReportStatus)
    : null;
}

export function normalizeReportEvidenceUrls(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const urls: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (trimmed.length === 0 || urls.includes(trimmed)) continue;
    urls.push(trimmed);
  }
  return urls.length > 0 ? urls : undefined;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export interface RideReportRowLike {
  id: unknown;
  ride_id: unknown;
  reporter_profile_id: unknown;
  reporter_type: unknown;
  report_type: unknown;
  severity: unknown;
  status: unknown;
  title: unknown;
  description: unknown;
  evidence_urls?: unknown;
  location_lat?: unknown;
  location_lng?: unknown;
  reported_at: unknown;
  reviewed_by?: unknown;
  reviewed_at?: unknown;
  resolution_notes?: unknown;
  admin_notes?: unknown;
  created_at: unknown;
  updated_at: unknown;
}

export interface NormalizedRideReport {
  id: string;
  ride_id: string;
  reporter_profile_id: string;
  reporter_type: ReporterType;
  report_type: ReportType;
  severity: ReportSeverity;
  status: ReportStatus;
  title: string;
  description: string;
  evidence_urls?: string[];
  location_lat?: number;
  location_lng?: number;
  reported_at: string;
  reviewed_by?: string;
  reviewed_at?: string;
  resolution_notes?: string;
  admin_notes?: string;
  created_at: string;
  updated_at: string;
}

export function resolveRideReportRow(row: RideReportRowLike): NormalizedRideReport | null {
  const id = nonEmptyString(row.id);
  const rideId = nonEmptyString(row.ride_id);
  const reporterProfileId = nonEmptyString(row.reporter_profile_id);
  const reporterType = normalizeReporterType(row.reporter_type);
  const reportType = normalizeReportType(row.report_type);
  const severity = normalizeReportSeverity(row.severity);
  const status = normalizeReportStatus(row.status);
  const reportedAt = nonEmptyString(row.reported_at);
  const createdAt = nonEmptyString(row.created_at);
  const updatedAt = nonEmptyString(row.updated_at);
  if (
    !id || !rideId || !reporterProfileId ||
    !reporterType || !reportType || !severity || !status ||
    !reportedAt || !createdAt || !updatedAt
  ) {
    return null;
  }

  const pair = normalizeCoordinatePair(
    typeof row.location_lat === "number" ? row.location_lat : null,
    typeof row.location_lng === "number" ? row.location_lng : null,
  );

  return {
    id,
    ride_id: rideId,
    reporter_profile_id: reporterProfileId,
    reporter_type: reporterType,
    report_type: reportType,
    severity,
    status,
    title: typeof row.title === "string" ? row.title : "",
    description: typeof row.description === "string" ? row.description : "",
    evidence_urls: normalizeReportEvidenceUrls(row.evidence_urls),
    location_lat: pair.lat ?? undefined,
    location_lng: pair.lng ?? undefined,
    reported_at: reportedAt,
    reviewed_by: optionalString(row.reviewed_by),
    reviewed_at: optionalString(row.reviewed_at),
    resolution_notes: optionalString(row.resolution_notes),
    admin_notes: optionalString(row.admin_notes),
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

/** Status que a moderacao pode comandar (nunca reabrir para `pending`). */
export type RideReportModerationStatus = Exclude<ReportStatus, "pending">;

export function normalizeRideReportModerationStatus(
  value: unknown,
): RideReportModerationStatus | null {
  const status = normalizeReportStatus(value);
  return status && status !== "pending" ? status : null;
}

export interface RideReportModerationCommand {
  reportId: string;
  status: RideReportModerationStatus;
  /** Nota comandada ja normalizada: texto com trim ou `null` (limpar). */
  resolutionNotes: string | null;
  adminNotes: string | null;
}

/**
 * Ack exato da RPC `moderate_ride_report` (retorna a linha `ride_reports`):
 * sucesso so quando a linha devolvida e a do alvo comandado, com o status e
 * as notas comandados. Ack ausente, de outro report, duplicado (array) ou
 * com status/notas divergentes nao prova a moderacao (onda336a).
 */
export function isExactRideReportModerationAck(
  data: unknown,
  command: RideReportModerationCommand,
): boolean {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const row = data as Record<string, unknown>;
  return (
    row.id === command.reportId &&
    normalizeReportStatus(row.status) === command.status &&
    row.resolution_notes === command.resolutionNotes &&
    row.admin_notes === command.adminNotes
  );
}
