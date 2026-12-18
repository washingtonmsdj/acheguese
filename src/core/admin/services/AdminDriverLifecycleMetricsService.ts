import { RIDE_STATUS } from "@/core/mobility/constants";
import { supabase } from "@/integrations/supabase";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

const PAGE_SIZE = 1000;
const ID_CHUNK_SIZE = 500;

interface RideLifecycleRow {
  id: string;
  driver_profile_id: string | null;
  status: string;
}

interface DriverModerationSuspensionRow {
  id: string;
  driver_profile_id: string;
  action: string;
}

type QueryError = { message?: string | null; code?: string | null } | null;
type QueryResult<T> = PromiseLike<{ data: T[] | null; error: QueryError }>;
type QueryBuilder<T> = QueryResult<T> & {
  select(columns: string): QueryBuilder<T>;
  in(column: string, values: readonly string[]): QueryBuilder<T>;
  eq(column: string, value: string): QueryBuilder<T>;
  order(column: string, options: { ascending: boolean }): QueryBuilder<T>;
  range(from: number, to: number): QueryBuilder<T>;
};

type AdminLifecycleDbClient = {
  from(table: "ride_requests"): QueryBuilder<RideLifecycleRow>;
  from(table: "driver_moderation_events"): QueryBuilder<DriverModerationSuspensionRow>;
};

const db = supabase as unknown as AdminLifecycleDbClient;

export interface AdminDriverLifecycleMetrics {
  assignedRideCount: number;
  driverCancelledRideCount: number;
  driverCancellationRate: number;
  suspensionCount: number;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

async function readRideRows(allProfileIds: readonly string[]): Promise<RideLifecycleRow[]> {
  const requested = new Set(allProfileIds);
  const rows: RideLifecycleRow[] = [];
  const seen = new Set<string>();

  for (let start = 0; start < allProfileIds.length; start += ID_CHUNK_SIZE) {
    const profileIds = allProfileIds.slice(start, start + ID_CHUNK_SIZE);
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await db
        .from("ride_requests")
        .select("id, driver_profile_id, status")
        .in("driver_profile_id", profileIds)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) {
        throw new Error(getFriendlyErrorMessage(error, "Não foi possível carregar as métricas do motorista. Tente novamente."));
      }
      // Null payload without error is not "zero rides": treating it as
      // an empty page invented 0 counts / 0% cancellation.
      if (!Array.isArray(data)) {
        throw new Error("Não foi possível carregar as métricas do motorista. Tente novamente.");
      }

      for (const row of data) {
        if (
          !row ||
          !isNonEmptyString(row.id) ||
          !isNonEmptyString(row.driver_profile_id) ||
          !requested.has(row.driver_profile_id) ||
          !isNonEmptyString(row.status) ||
          seen.has(row.id)
        ) {
          throw new Error("Não foi possível carregar as métricas do motorista. Tente novamente.");
        }
        seen.add(row.id);
        rows.push(row);
      }
      if (data.length < PAGE_SIZE) break;
    }
  }

  return rows;
}

async function readSuspensionRows(
  allProfileIds: readonly string[],
): Promise<DriverModerationSuspensionRow[]> {
  const requested = new Set(allProfileIds);
  const rows: DriverModerationSuspensionRow[] = [];
  const seen = new Set<string>();

  for (let start = 0; start < allProfileIds.length; start += ID_CHUNK_SIZE) {
    const profileIds = allProfileIds.slice(start, start + ID_CHUNK_SIZE);
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await db
        .from("driver_moderation_events")
        .select("id, driver_profile_id, action")
        .in("driver_profile_id", profileIds)
        .eq("action", "suspended")
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) {
        throw new Error(getFriendlyErrorMessage(error, "Não foi possível carregar o histórico de suspensão. Tente novamente."));
      }
      if (!Array.isArray(data)) {
        throw new Error("Não foi possível carregar o histórico de suspensão. Tente novamente.");
      }

      for (const row of data) {
        if (
          !row ||
          !isNonEmptyString(row.id) ||
          !isNonEmptyString(row.driver_profile_id) ||
          !requested.has(row.driver_profile_id) ||
          row.action !== "suspended" ||
          seen.has(row.id)
        ) {
          throw new Error("Não foi possível carregar o histórico de suspensão. Tente novamente.");
        }
        seen.add(row.id);
        rows.push(row);
      }
      if (data.length < PAGE_SIZE) break;
    }
  }

  return rows;
}

export class AdminDriverLifecycleMetricsService {
  static async load(
    profileIds: readonly string[],
  ): Promise<Map<string, AdminDriverLifecycleMetrics>> {
    const uniqueProfileIds = [...new Set(profileIds.filter(Boolean))];
    const metrics = new Map<string, AdminDriverLifecycleMetrics>();

    for (const profileId of uniqueProfileIds) {
      metrics.set(profileId, {
        assignedRideCount: 0,
        driverCancelledRideCount: 0,
        driverCancellationRate: 0,
        suspensionCount: 0,
      });
    }

    if (uniqueProfileIds.length === 0) return metrics;

    const [rideRows, suspensionRows] = await Promise.all([
      readRideRows(uniqueProfileIds),
      readSuspensionRows(uniqueProfileIds),
    ]);

    for (const ride of rideRows) {
      const current = metrics.get(ride.driver_profile_id as string);
      if (!current) throw new Error("Não foi possível carregar as métricas do motorista. Tente novamente.");

      current.assignedRideCount += 1;
      if (ride.status === RIDE_STATUS.CANCELLED_BY_DRIVER) {
        current.driverCancelledRideCount += 1;
      }
    }

    for (const suspension of suspensionRows) {
      const current = metrics.get(suspension.driver_profile_id);
      if (!current) throw new Error("Não foi possível carregar o histórico de suspensão. Tente novamente.");
      current.suspensionCount += 1;
    }

    for (const current of metrics.values()) {
      current.driverCancellationRate = current.assignedRideCount > 0
        ? (current.driverCancelledRideCount / current.assignedRideCount) * 100
        : 0;
    }

    return metrics;
  }
}
