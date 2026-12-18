import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  order(column: string, options: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

const PRESENCE_PAGE_SIZE = 1000;

type PresenceDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const presenceDb = supabase as unknown as PresenceDbClient;

export interface AdminDriverPresenceRow {
  profile_id: string;
  is_online: boolean;
  is_available: boolean;
  current_lat: number | null;
  current_lng: number | null;
  last_location_update: string | null;
  last_seen_at: string | null;
  active_ride_id: string | null;
  active_ride_mode: string | null;
}

function malformed(detail: string): Error {
  return new Error(
    `AdminDriverPresenceReadService: linha de presenca malformada (${detail})`,
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseNullableCoordinate(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | null {
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  ) {
    throw malformed(`${field} fora do dominio WGS84`);
  }
  return value;
}

function parseNullableTimestamp(value: unknown, field: string): string | null {
  if (value === null) return null;
  if (!isNonEmptyString(value) || Number.isNaN(Date.parse(value))) {
    throw malformed(`${field} nao e um instante valido`);
  }
  return value;
}

function parseNullableId(value: unknown, field: string): string | null {
  if (value === null) return null;
  if (!isNonEmptyString(value)) throw malformed(`${field} invalido`);
  return value;
}

/**
 * Valida uma linha crua de `driver_availability` contra o contrato
 * gerado (profile_id/is_online/is_available NOT NULL, demais
 * anulaveis). Linha malformada lanca: descartar em silencio
 * afirmaria "motorista ausente/offline" sem prova, e aceitar
 * `is_online: "true"`/coordenada fora do dominio inventaria
 * presenca/localizacao que a leitura nao comprovou.
 */
function parsePresenceRow(raw: unknown): AdminDriverPresenceRow {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw malformed("linha nao e um objeto");
  }
  const row = raw as Record<string, unknown>;

  if (!isNonEmptyString(row.profile_id)) {
    throw malformed("profile_id ausente");
  }
  if (typeof row.is_online !== "boolean") {
    throw malformed("is_online nao e booleano");
  }
  if (typeof row.is_available !== "boolean") {
    throw malformed("is_available nao e booleano");
  }

  const currentLat = parseNullableCoordinate(row.current_lat, "current_lat", -90, 90);
  const currentLng = parseNullableCoordinate(row.current_lng, "current_lng", -180, 180);
  if ((currentLat === null) !== (currentLng === null)) {
    throw malformed("coordenada parcial (lat sem lng ou vice-versa)");
  }

  return {
    profile_id: row.profile_id,
    is_online: row.is_online,
    is_available: row.is_available,
    current_lat: currentLat,
    current_lng: currentLng,
    last_location_update: parseNullableTimestamp(
      row.last_location_update,
      "last_location_update",
    ),
    last_seen_at: parseNullableTimestamp(row.last_seen_at, "last_seen_at"),
    active_ride_id: parseNullableId(row.active_ride_id, "active_ride_id"),
    active_ride_mode: parseNullableId(row.active_ride_mode, "active_ride_mode"),
  };
}

/**
 * Admin read model for physical/operational driver presence.
 *
 * The source is exclusively `driver_availability`. Access remains governed by
 * the existing owner-or-admin SELECT policy; this service does not add grants,
 * bypass RLS or synthesize state from `driver_data`.
 *
 * Both reads are exhausted page by page (stable order by profile_id): a
 * single PostgREST request silently caps at 1000 rows, so past 1000
 * simultaneously online drivers the excess would vanish from presence
 * before any downstream read (directory, map, snapshots) could see it.
 * An error on any page aborts the read — no partial set is ever returned
 * as if it were the whole set. A null payload without an error is a
 * broken read, not proven emptiness, and malformed/duplicate rows
 * abort instead of being dropped or invented.
 */
export class AdminDriverPresenceReadService {
  private static async fetchAll(options: {
    profileIds?: readonly string[];
    onlineOnly: boolean;
  }): Promise<AdminDriverPresenceRow[]> {
    const requested = options.profileIds ? new Set(options.profileIds) : null;
    const rows: AdminDriverPresenceRow[] = [];
    const seen = new Set<string>();

    for (let from = 0; ; from += PRESENCE_PAGE_SIZE) {
      let query = presenceDb
        .from<unknown>("driver_availability")
        .select(
          "profile_id, is_online, is_available, current_lat, current_lng, last_location_update, last_seen_at, active_ride_id, active_ride_mode",
        );

      if (options.profileIds) {
        query = query.in("profile_id", options.profileIds);
      }
      if (options.onlineOnly) {
        query = query.eq("is_online", true);
      }

      const { data, error } = await query
        .order("profile_id", { ascending: true })
        .range(from, from + PRESENCE_PAGE_SIZE - 1);

      if (error) throw error;
      if (!Array.isArray(data)) {
        throw new Error(
          "AdminDriverPresenceReadService: payload sem lista de presenca",
        );
      }

      for (const raw of data) {
        const row = parsePresenceRow(raw);
        if (seen.has(row.profile_id)) {
          throw malformed(`profile_id duplicado ${row.profile_id}`);
        }
        seen.add(row.profile_id);
        if (requested && !requested.has(row.profile_id)) {
          throw malformed(`profile_id fora do conjunto pedido ${row.profile_id}`);
        }
        if (options.onlineOnly && row.is_online !== true) {
          throw malformed(`linha offline em leitura de online ${row.profile_id}`);
        }
        rows.push(row);
      }
      if (data.length < PRESENCE_PAGE_SIZE) break;
    }

    return rows;
  }

  static async list(profileIds?: readonly string[]): Promise<AdminDriverPresenceRow[]> {
    if (profileIds) {
      if (profileIds.length === 0) return [];
      if (profileIds.some((id) => !isNonEmptyString(id))) {
        throw malformed("profileIds contem id invalido");
      }
    }

    try {
      return await AdminDriverPresenceReadService.fetchAll({
        profileIds,
        onlineOnly: false,
      });
    } catch (error) {
      logger.error("AdminDriverPresenceReadService.list", error as Error, {
        profileCount: profileIds?.length ?? null,
      });
      throw error;
    }
  }

  static async listOnline(): Promise<AdminDriverPresenceRow[]> {
    try {
      return await AdminDriverPresenceReadService.fetchAll({ onlineOnly: true });
    } catch (error) {
      logger.error("AdminDriverPresenceReadService.listOnline", error as Error);
      throw error;
    }
  }
}
