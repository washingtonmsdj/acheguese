import { RIDE_STATUS } from "@/core/mobility/constants";
import { supabase } from "@/integrations/supabase";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

const PAGE_SIZE = 1000;
const ID_CHUNK_SIZE = 500;

interface RideLifecycleRow {
  id: string;
  driver_profile_id: string;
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

const RIDE_ERROR = "Não foi possível carregar as métricas do motorista. Tente novamente.";
const SUSPENSION_ERROR = "Não foi possível carregar o histórico de suspensão. Tente novamente.";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// Payload nulo sem erro, linha fora do contrato, motorista fora do
// conjunto pedido ou id repetido entre páginas NÃO são "zero
// corridas / zero suspensões": são leitura não comprovada. Lançar
// (erro ≠ vazio) em vez de afirmar métrica inventada no admin.
function assertPage<T extends { id: string; driver_profile_id: string }>(
  data: T[] | null,
  profileIds: ReadonlySet<string>,
  seenIds: Set<string>,
  errorMessage: string,
  isValidRow: (row: T) => boolean,
): T[] {
  if (!Array.isArray(data)) {
    throw new Error(errorMessage);
  }
  for (const row of data) {
    if (
      !row ||
      typeof row !== "object" ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.driver_profile_id) ||
      !profileIds.has(row.driver_profile_id) ||
      seenIds.has(row.id) ||
      !isValidRow(row)
    ) {
      throw new Error(errorMessage);
    }
    seenIds.add(row.id);
  }
  return data;
}

async function readRideRows(allProfileIds: readonly string[]): Promise<RideLifecycleRow[]> {
  const rows: RideLifecycleRow[] = [];
  const requested = new Set(allProfileIds);
  const seenIds = new Set<string>();

  // Lotes: lista longa de ids num unico `in` estoura o tamanho da URL.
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
        throw new Error(getFriendlyErrorMessage(error, RIDE_ERROR));
      }

      const page = assertPage(data, requested, seenIds, RIDE_ERROR, (row) =>
        isNonEmptyString(row.status),
      );
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }

  return rows;
}

async function readSuspensionRows(
  allProfileIds: readonly string[],
): Promise<DriverModerationSuspensionRow[]> {
  const rows: DriverModerationSuspensionRow[] = [];
  const requested = new Set(allProfileIds);
  const seenIds = new Set<string>();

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
        throw new Error(getFriendlyErrorMessage(error, SUSPENSION_ERROR));
      }

      const page = assertPage(data, requested, seenIds, SUSPENSION_ERROR, (row) =>
        row.action === "suspended",
      );
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }

  return rows;
}

export class AdminDriverLifecycleMetricsService {
  static async load(
    profileIds: readonly string[],
  ): Promise<Map<string, AdminDriverLifecycleMetrics>> {
    if (!Array.isArray(profileIds) || profileIds.some((id) => !isNonEmptyString(id))) {
      throw new Error(RIDE_ERROR);
    }
    const uniqueProfileIds = [...new Set(profileIds)];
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
      const current = metrics.get(ride.driver_profile_id);
      if (!current) throw new Error(RIDE_ERROR);

      current.assignedRideCount += 1;
      if (ride.status === RIDE_STATUS.CANCELLED_BY_DRIVER) {
        current.driverCancelledRideCount += 1;
      }
    }

    for (const suspension of suspensionRows) {
      const current = metrics.get(suspension.driver_profile_id);
      if (!current) throw new Error(SUSPENSION_ERROR);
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
