import { supabase } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import { logger } from "@/shared/utils/logger";
import type { Json } from "@/shared/types/json";
import { DriverEarningsReadService } from "./DriverEarningsReadService";
import { RideRatingService } from "./RideRatingService";
import { normalizeDriverRating } from "./driverRating";
import { resolveDriverLicenseExpiryState } from "../utils/driverRegistration";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  limit(count: number): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
  single(): Promise<SingleQueryPayload<TRow>>;
};

type MobilityDriverQueriesDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const mobilityDriverQueriesDb = supabase as unknown as MobilityDriverQueriesDbClient;

function isProfileSuspended(profile: Record<string, unknown> | null): boolean {
  const suspended = Boolean(profile?.is_suspended ?? profile?.suspended ?? false);
  if (!suspended) return false;

  const suspendedUntil = typeof profile?.suspended_until === "string" ? profile.suspended_until : null;
  if (!suspendedUntil) return true;

  const until = new Date(suspendedUntil);
  return Number.isNaN(until.getTime()) || until > new Date();
}

export interface DriverOfferCapabilitiesRow {
  is_verified: boolean | null;
  is_suspended: boolean | null;
  subscription_active: boolean | null;
  can_do_delivery: boolean | null;
  can_do_rides: boolean | null;
  license_expiry: string | null;
  /**
   * Derivado de `license_expiry` no momento da leitura (onda motoboy 6):
   * `is_verified` é o retrato da aprovação, mas a CNH vence depois dela —
   * os portões operacionais conferem a validade atual, não o retrato.
   */
  license_currently_valid: boolean;
}

type DriverCompleteProfileRow = {
  profile_id: string | null;
  display_name: string | null;
  avg_rating: number | null;
  total_rides: number | null;
  avatar_url: string | null;
  created_at: string | null;
  updated_at: string | null;
  vehicle: Json | null;
};

type DriverDirectoryProfileRelation = {
  name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  neighborhood: string | null;
  city: string | null;
};

type DriverDirectoryRow = {
  profile_id: string;
  rating: number | null;
  total_rides: number;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
  license_number: string | null;
  license_category: string | null;
  license_expiry: string | null;
  license_state: string | null;
  vehicle_model: string | null;
  vehicle_color: string | null;
  vehicle_plate: string | null;
  vehicle_year: number | null;
  profiles:
    | DriverDirectoryProfileRelation
    | readonly DriverDirectoryProfileRelation[]
    | null;
};

function normalizeDirectoryProfile(
  value: DriverDirectoryRow["profiles"],
): DriverDirectoryProfileRelation | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value as DriverDirectoryProfileRelation | null;
}

function getVehicleField(vehicle: Json | null, key: string): string {
  if (!vehicle || typeof vehicle !== "object" || Array.isArray(vehicle)) return "";
  const value = vehicle[key];
  return typeof value === "string" ? value : "";
}

export async function getDriverOfferCapabilities(
  driverProfileId: string,
): Promise<DriverOfferCapabilitiesRow | null> {
  const profilePromise = profileService.getProfileById(driverProfileId).catch(() => null);

  const query = await mobilityDriverQueriesDb
    .from<
      Omit<
        DriverOfferCapabilitiesRow,
        "is_suspended" | "license_currently_valid"
      >
    >("driver_data")
    .select(
      "is_verified, subscription_active, can_do_delivery, can_do_rides, license_expiry",
    )
    .eq("profile_id", driverProfileId)
    .maybeSingle();

  if (query.error) throw query.error;
  if (!query.data) return null;

  const profile = await profilePromise;
  return {
    ...query.data,
    license_currently_valid:
      resolveDriverLicenseExpiryState(query.data.license_expiry) === "valid",
    // Perfil nao lido (erro/ausente) e suspensao DESCONHECIDA (null),
    // nunca "nao suspenso": os portoes fail-closed bloqueiam (onda 284B).
    is_suspended: profile
      ? isProfileSuspended(profile as Record<string, unknown>)
      : null,
  };
}

const DRIVER_DIRECTORY_PAGE_SIZE = 1000;

/**
 * Driver directory read model used by admin tooling.
 *
 * Registration facts come from driver_data, public identity/location labels come
 * from the related profile row, and operational presence is intentionally NOT
 * read here. AdminMobilityRuntimeService overlays driver_availability separately.
 */
export async function getDriverProfiles(): Promise<{ data: unknown[]; error: unknown }> {
  try {
    // Pagina ate esgotar: uma consulta unica e cortada pelo
    // PostgREST em 1000 linhas e o diretorio de motoristas do
    // admin perderia em silencio todo motorista alem do 1000o
    // (familia das ondas admin 18/19/21).
    const rows: DriverDirectoryRow[] = [];
    for (let from = 0; ; from += DRIVER_DIRECTORY_PAGE_SIZE) {
      const { data, error } = await mobilityDriverQueriesDb
        .from<DriverDirectoryRow>("driver_data")
        .select(
          "profile_id, rating, total_rides, is_verified, created_at, updated_at, license_number, license_category, license_expiry, license_state, vehicle_model, vehicle_color, vehicle_plate, vehicle_year, profiles!inner(name, display_name, avatar_url, neighborhood, city)",
        )
        .order("created_at", { ascending: false })
        .order("profile_id", { ascending: true })
        .range(from, from + DRIVER_DIRECTORY_PAGE_SIZE - 1);

      if (error) return { data: [], error };

      const page = data ?? [];
      rows.push(...page);
      if (page.length < DRIVER_DIRECTORY_PAGE_SIZE) break;
    }

    return {
      data: rows.map((row) => {
        const profile = normalizeDirectoryProfile(row.profiles);
        return {
          profile_id: row.profile_id,
          name: profile?.display_name ?? profile?.name ?? null,
          avatar_url: profile?.avatar_url ?? null,
          neighborhood: profile?.neighborhood ?? null,
          city: profile?.city ?? null,
          rating: normalizeDriverRating(row.rating),
          total_rides: row.total_rides,
          is_verified: row.is_verified,
          created_at: row.created_at,
          updated_at: row.updated_at,
          license_number: row.license_number,
          license_category: row.license_category,
          license_expiry: row.license_expiry,
          license_state: row.license_state,
          vehicle_model: row.vehicle_model,
          vehicle_color: row.vehicle_color,
          vehicle_plate: row.vehicle_plate,
          vehicle_year: row.vehicle_year,
        };
      }),
      error: null,
    };
  } catch (error) {
    logger.error("MobilityQueries.getDriverProfiles", error as Error);
    return { data: [], error };
  }
}

export async function getTopDrivers(
  opts: { minRides?: number; limit?: number } = {},
): Promise<unknown[]> {
  try {
    const { minRides = 1, limit = 10 } = opts;
    const { data, error } = await mobilityDriverQueriesDb
      .from<DriverCompleteProfileRow>("driver_complete_profile")
      .select("profile_id, display_name, avg_rating, total_rides, avatar_url")
      .gte("total_rides", minRides)
      .order("avg_rating", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return (data ?? [])
      .filter((row) => Boolean(row.profile_id))
      .map((row) => ({
        id: row.profile_id as string,
        name: row.display_name,
        rating: normalizeDriverRating(row.avg_rating),
        total_rides: row.total_rides ?? 0,
        profile: { avatar_url: row.avatar_url },
      }));
  } catch (error) {
    logger.error("MobilityQueries.getTopDrivers", error as Error);
    return [];
  }
}

function provenRecordCount(
  result: QueryPayload<{ id: string }>,
  label: string,
): number {
  if (result.error) {
    throw new Error(
      `getMobilityStats: ${label} count failed: ${result.error.message ?? result.error.code ?? "unknown error"}`,
    );
  }
  // count ausente/fora do contrato não é zero: é leitura não provada.
  if (!Number.isSafeInteger(result.count) || (result.count as number) < 0) {
    throw new Error(`getMobilityStats: ${label} count not proven`);
  }
  return result.count as number;
}

export async function getMobilityStats(): Promise<{ total_drivers: number; total_rides: number }> {
  try {
    const [driversResult, ridesResult] = await Promise.all([
      mobilityDriverQueriesDb.from<{ id: string }>("driver_data").select("id", { count: "exact", head: true }),
      mobilityDriverQueriesDb.from<{ id: string }>("ride_requests").select("id", { count: "exact", head: true }),
    ]);

    return {
      total_drivers: provenRecordCount(driversResult, "drivers"),
      total_rides: provenRecordCount(ridesResult, "rides"),
    };
  } catch (error) {
    logger.error("MobilityQueries.getMobilityStats", error as Error);
    throw error;
  }
}

/**
 * G74: earnings are already custody-attributed by the server-side read model.
 * No terminal ride metadata is fetched by the browser.
 */
export async function getDriverEarnings(driverProfileId: string): Promise<unknown[]> {
  // Erro de leitura não é "sem ganhos": propaga para quem chama mostrar
  // erro/retry. Vazio provado continua []. Identidade em branco recusa
  // antes do broker (ganhos amarrados ao dono, nunca sob id não provado).
  if (typeof driverProfileId !== "string" || driverProfileId.trim().length === 0) {
    throw new Error("getDriverEarnings requires a proven driver profile id");
  }
  try {
    return await DriverEarningsReadService.list(driverProfileId);
  } catch (error) {
    logger.error("MobilityQueries.getDriverEarnings", error as Error);
    throw error;
  }
}

export async function getCompletedRidePaymentsByDriver(
  driverProfileId: string,
  sinceIso?: string,
): Promise<unknown[]> {
  const rows = await DriverEarningsReadService.list(driverProfileId, { sinceIso });
  return rows.map((row) => ({
    created_at: row.created_at,
    actual_fare: row.actual_fare,
    final_price: row.final_price,
  }));
}

/**
 * Public/participant-facing driver summary. The view contract exposes vehicle
 * as JSON, not flattened vehicle_* columns; parse only the supported keys.
 */
export async function getDriverCompleteProfile(profileId: string): Promise<{
  display_name: string;
  vehicle_model: string;
  vehicle_color: string;
  vehicle_plate: string;
  avg_rating: number;
} | null> {
  try {
    const { data, error } = await mobilityDriverQueriesDb
      .from<Pick<DriverCompleteProfileRow, "display_name" | "vehicle" | "avg_rating">>("driver_complete_profile")
      .select("display_name, vehicle, avg_rating")
      .eq("profile_id", profileId)
      .single();

    if (error) throw error;
    return {
      display_name: data.display_name ?? "Motorista",
      vehicle_model: getVehicleField(data.vehicle, "model"),
      vehicle_color: getVehicleField(data.vehicle, "color"),
      vehicle_plate: getVehicleField(data.vehicle, "plate"),
      avg_rating: normalizeDriverRating(data.avg_rating),
    };
  } catch (error) {
    logger.error("MobilityQueries.getDriverCompleteProfile", { profileId, error });
    return null;
  }
}

async function resolvePassengerRatingProfileId(userOrProfileId: string): Promise<string | null> {
  // Erro de leitura propaga (onda 294B): as queries de perfil ja lancam
  // em erro e devolvem null so em ausencia comprovada. Engolir o erro
  // aqui afirmava "perfil nao encontrado" e rating 0 numa falha.
  const directProfile = await profileService.getProfileById(userOrProfileId);
  if (directProfile?.id) return directProfile.id;

  const personalProfile = await profileService.getProfileByType(
    userOrProfileId,
    "personal",
  );
  if (personalProfile?.id) return personalProfile.id;

  const activeProfile = await profileService.getActiveProfile(userOrProfileId);
  return activeProfile?.id ?? null;
}

/**
 * Passenger reputation read.
 *
 * The UI historically passed an auth user id while the rating RPC expects a
 * profile id. Resolve either form here so callers cannot silently query the
 * wrong identity. A profile with no ratings is represented as 0, never as a
 * fabricated perfect 5.0 score. Erro de leitura PROPAGA (onda 294B):
 * 0 so significa ausencia comprovada de avaliacoes, nunca falha.
 */
export async function getPassengerRating(userOrProfileId: string): Promise<number> {
  try {
    const profileId = await resolvePassengerRatingProfileId(userOrProfileId);
    if (!profileId) {
      logger.warn("MobilityQueries.getPassengerRating - profile not found", {
        userOrProfileId,
      });
      return 0;
    }

    const summary = await RideRatingService.getSummary(profileId);
    return summary.totalRatings > 0
      ? Number(summary.averageRating.toFixed(1))
      : 0;
  } catch (error) {
    logger.error("MobilityQueries.getPassengerRating", error as Error, {
      userOrProfileId,
    });
    throw error;
  }
}
