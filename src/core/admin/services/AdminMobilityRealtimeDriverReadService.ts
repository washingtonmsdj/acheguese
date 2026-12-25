import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns: string): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  order(column: string, options: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

const REALTIME_DRIVER_PAGE_SIZE = 1000;

type RealtimeDriverDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const realtimeDriverDb = supabase as unknown as RealtimeDriverDbClient;

export type AdminMobilityRealtimeDriverMetricRow = Pick<
  Tables<"driver_data">,
  "rating" | "is_verified"
>;

type DriverIdentityRelation = {
  name: string | null;
  display_name: string | null;
  avatar_url: string | null;
};

type DriverOnlineDirectoryDbRow = Pick<
  Tables<"driver_data">,
  "profile_id" | "rating" | "total_rides" | "vehicle_model" | "vehicle_plate"
> & {
  profiles:
    | DriverIdentityRelation
    | readonly DriverIdentityRelation[]
    | null;
};

export type AdminMobilityRealtimeOnlineDriverRow = {
  profile_id: string;
  /** Null = nome nao provado; nunca "Motorista" inventado. */
  name: string | null;
  avatar_url: string | null;
  /** Null = sem avaliacao (coluna anulavel ou 0); nunca nota 0 afirmada. */
  rating: number | null;
  total_rides: number;
  vehicle_model: string | null;
  vehicle_plate: string | null;
};

function contractError(detail: string): Error {
  return new Error(
    `AdminMobilityRealtimeDriverReadService: linha fora do contrato (${detail})`,
  );
}

function optionalText(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw contractError(field);
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function parseRating(value: unknown): number | null {
  // Convencao de leitura (driverRating): null/0 = sem avaliacao.
  if (value === null || value === undefined || value === 0) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 5) {
    throw contractError("rating");
  }
  return value;
}

function parseTotalRides(value: unknown): number {
  // Coluna nao anulavel no schema gerado: null e violacao de contrato,
  // nao "0 corridas" provado.
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw contractError("total_rides");
  }
  return value;
}

function normalizeIdentity(
  value: DriverOnlineDirectoryDbRow["profiles"],
): DriverIdentityRelation {
  // O select usa profiles!inner: relacao ausente ou multipla e quebra
  // de contrato, nao motorista sem nome.
  const relation = Array.isArray(value)
    ? value.length === 1
      ? value[0]
      : null
    : value;
  if (!relation || typeof relation !== "object") {
    throw contractError("profiles");
  }
  return relation;
}

function parseMetricRow(
  row: AdminMobilityRealtimeDriverMetricRow,
): AdminMobilityRealtimeDriverMetricRow {
  if (!row || typeof row !== "object") throw contractError("metric row");
  if (typeof row.is_verified !== "boolean") {
    throw contractError("is_verified");
  }
  return { rating: parseRating(row.rating), is_verified: row.is_verified };
}

function parseDirectoryRow(
  row: DriverOnlineDirectoryDbRow,
  requested: ReadonlySet<string>,
  seen: Set<string>,
): AdminMobilityRealtimeOnlineDriverRow {
  if (!row || typeof row !== "object") throw contractError("directory row");
  if (typeof row.profile_id !== "string" || row.profile_id.trim() === "") {
    throw contractError("profile_id");
  }
  if (!requested.has(row.profile_id)) throw contractError("profile_id fora do conjunto");
  if (seen.has(row.profile_id)) throw contractError("profile_id duplicado");
  seen.add(row.profile_id);

  const profile = normalizeIdentity(row.profiles);
  return {
    profile_id: row.profile_id,
    name:
      optionalText(profile.display_name, "display_name") ??
      optionalText(profile.name, "name"),
    avatar_url: optionalText(profile.avatar_url, "avatar_url"),
    rating: parseRating(row.rating),
    total_rides: parseTotalRides(row.total_rides),
    vehicle_model: optionalText(row.vehicle_model, "vehicle_model"),
    vehicle_plate: optionalText(row.vehicle_plate, "vehicle_plate"),
  };
}

/**
 * Realtime driver read boundary.
 *
 * Global/all-time metrics need only rating + verification. Identity, avatar and
 * vehicle data are loaded only for profile IDs that are currently online.
 * Presence itself remains exclusively owned by driver_availability.
 *
 * The metric read is exhausted page by page (stable order by profile_id):
 * a single PostgREST request silently caps at 1000 rows, which would turn
 * driver totals and the verification rate into numbers about an arbitrary
 * subset. An error on any page aborts the read — no partial set is ever
 * returned as if it were the whole set.
 *
 * The online directory read is exhausted the same way: the ID set comes
 * from presence, and past 1000 simultaneously online drivers a single
 * `.in(...)` request would silently drop the excess from the realtime
 * panel — the drivers who most need an identity on screen.
 *
 * Identity is never invented: a null payload is not an empty directory,
 * an unproven name/rating stays null (never "Motorista"/nota 0), and a
 * row outside the generated contract (rating fora de 0-5, total_rides
 * nulo/negativo, profiles ausente apesar do !inner, duplicado ou fora
 * do conjunto pedido) aborts the read instead of reaching the panel.
 */
export class AdminMobilityRealtimeDriverReadService {
  static async listMetricRows(): Promise<AdminMobilityRealtimeDriverMetricRow[]> {
    try {
      const rows: AdminMobilityRealtimeDriverMetricRow[] = [];

      for (let from = 0; ; from += REALTIME_DRIVER_PAGE_SIZE) {
        const { data, error } = await realtimeDriverDb
          .from<AdminMobilityRealtimeDriverMetricRow>("driver_data")
          .select("rating, is_verified")
          .order("profile_id", { ascending: true })
          .range(from, from + REALTIME_DRIVER_PAGE_SIZE - 1);

        if (error) throw error;
        if (!Array.isArray(data)) throw contractError("payload sem lista");

        rows.push(...data.map(parseMetricRow));
        if (data.length < REALTIME_DRIVER_PAGE_SIZE) break;
      }

      return rows;
    } catch (error) {
      logger.error("AdminMobilityRealtimeDriverReadService.listMetricRows", error as Error);
      throw error;
    }
  }

  static async listOnlineDirectory(
    profileIds: readonly string[],
  ): Promise<AdminMobilityRealtimeOnlineDriverRow[]> {
    if (profileIds.length === 0) return [];
    const requested = new Set<string>();
    for (const id of profileIds) {
      if (typeof id !== "string" || id.trim() === "") {
        throw contractError("profileIds");
      }
      requested.add(id);
    }

    try {
      const rows: AdminMobilityRealtimeOnlineDriverRow[] = [];
      const seen = new Set<string>();

      for (let from = 0; ; from += REALTIME_DRIVER_PAGE_SIZE) {
        const { data, error } = await realtimeDriverDb
          .from<DriverOnlineDirectoryDbRow>("driver_data")
          .select(
            "profile_id, rating, total_rides, vehicle_model, vehicle_plate, profiles!inner(name, display_name, avatar_url)",
          )
          .in("profile_id", profileIds)
          .order("profile_id", { ascending: true })
          .range(from, from + REALTIME_DRIVER_PAGE_SIZE - 1);

        if (error) throw error;
        if (!Array.isArray(data)) throw contractError("payload sem lista");

        rows.push(...data.map((row) => parseDirectoryRow(row, requested, seen)));
        if (data.length < REALTIME_DRIVER_PAGE_SIZE) break;
      }

      return rows;
    } catch (error) {
      logger.error("AdminMobilityRealtimeDriverReadService.listOnlineDirectory", error as Error, {
        profileCount: profileIds.length,
      });
      throw error;
    }
  }
}
