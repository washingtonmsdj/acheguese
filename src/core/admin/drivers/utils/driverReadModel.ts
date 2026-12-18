/**
 * Read model admin de motoristas (onda 308B) — composição fail-closed.
 *
 * Antes a composição vivia inline em useDriverManagement.loadDrivers e
 * afirmava fato sem prova: linha malformada era filtrada em silêncio
 * (total/pendentes/aprovados/online/total de corridas sobre um
 * subconjunto arbitrário), nome ausente virava "Motorista" inventado,
 * rating/total_rides ausentes viravam 0, Boolean("false") virava
 * online/verificado, profile_id duplicado contava em dobro e moderação
 * ausente virava "não suspenso".
 *
 * Contrato (schema gerado + overlays): driver_data.profile_id/
 * total_rides/is_verified/created_at e profiles.name (!inner) são não
 * anuláveis; rating já chega normalizado 0–5 (driverRating) e presença
 * já chega booleana do overlay de driver_availability. Fora disso a
 * leitura lança — o hook já mostra erro e limpa a lista, em vez de
 * exibir números inventados. [] só com vazio comprovado.
 */
import { AdminDriverModerationService, type DriverModerationRow } from "@/core/admin/services/AdminDriverModerationService";
import type { DriverRequest } from "../sections/types";

function fail(field: string): never {
  throw new Error(`AdminMotoristas: linha de motorista fora do contrato (${field})`);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") fail(field);
  return value as string;
}

function nullableString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") fail(field);
  return value as string;
}

function requiredBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") fail(field);
  return value as boolean;
}

function validTimestamp(value: unknown, field: string): string {
  const text = requiredString(value, field);
  if (Number.isNaN(new Date(text).getTime())) fail(field);
  return text;
}

export function mapAdminDriverRows(
  rows: readonly unknown[],
  moderationMap: ReadonlyMap<string, DriverModerationRow>,
): DriverRequest[] {
  const seen = new Set<string>();
  return rows.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      fail("linha");
    }
    const row = value as Record<string, unknown>;
    const profileId = requiredString(row.profile_id, "profile_id");
    if (seen.has(profileId)) fail("profile_id duplicado");
    seen.add(profileId);

    const moderation = moderationMap.get(profileId);
    if (!moderation) fail("moderação ausente");

    const rating = row.rating;
    if (
      typeof rating !== "number" ||
      !Number.isFinite(rating) ||
      rating < 0 ||
      rating > 5
    ) {
      fail("rating");
    }
    const totalRides = row.total_rides;
    if (
      typeof totalRides !== "number" ||
      !Number.isInteger(totalRides) ||
      totalRides < 0
    ) {
      fail("total_rides");
    }
    const vehicleYear = row.vehicle_year;
    if (
      vehicleYear !== null &&
      vehicleYear !== undefined &&
      (typeof vehicleYear !== "number" || !Number.isInteger(vehicleYear))
    ) {
      fail("vehicle_year");
    }

    return {
      id: profileId,
      profile_id: profileId,
      name: requiredString(row.name, "name"),
      avatar_url: nullableString(row.avatar_url, "avatar_url"),
      vehicle_plate: nullableString(row.vehicle_plate, "vehicle_plate"),
      vehicle_model: nullableString(row.vehicle_model, "vehicle_model"),
      vehicle_year: (vehicleYear as number | null | undefined) ?? null,
      license_number: nullableString(row.license_number, "license_number"),
      license_category: nullableString(row.license_category, "license_category"),
      license_expiry: nullableString(row.license_expiry, "license_expiry"),
      license_state: nullableString(row.license_state, "license_state"),
      is_online: requiredBoolean(row.is_online, "is_online"),
      rating: rating as number,
      total_rides: totalRides as number,
      created_at: validTimestamp(row.created_at, "created_at"),
      updated_at: nullableString(row.updated_at, "updated_at"),
      neighborhood: nullableString(row.neighborhood, "neighborhood"),
      city: nullableString(row.city, "city"),
      verification_status: AdminDriverModerationService.resolveVerificationStatus({
        verificationStatus: moderation.verification_status,
        fallbackVerified: requiredBoolean(row.is_verified, "is_verified"),
      }),
      verification_rejection_reason: nullableString(
        moderation.verification_rejection_reason,
        "verification_rejection_reason",
      ),
      is_suspended: requiredBoolean(moderation.is_suspended, "is_suspended"),
      suspended_at: nullableString(moderation.suspended_at, "suspended_at"),
      suspended_until: nullableString(moderation.suspended_until, "suspended_until"),
      suspension_reason: nullableString(moderation.suspension_reason, "suspension_reason"),
    };
  });
}

/** Ids provados das linhas, para pedir a moderação sem descartar linha. */
export function adminDriverProfileIds(rows: readonly unknown[]): string[] {
  return rows.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      fail("linha");
    }
    return requiredString(
      (value as Record<string, unknown>).profile_id,
      "profile_id",
    );
  });
}
