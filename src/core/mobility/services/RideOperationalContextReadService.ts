import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
};

type TableClient<TRow> = {
  select(columns: string): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
};

type RideOperationalDbClient = {
  from<TRow = Record<string, unknown>>(table: "ride_requests"): TableClient<TRow>;
};

const rideOperationalDb = supabase as unknown as RideOperationalDbClient;

export interface RideLifecycleContext {
  id: string;
  status: string;
  passenger_profile_id: string;
  driver_profile_id: string | null;
  ride_mode: string | null;
}

export interface FailedDeliveryOperationalContext extends RideLifecycleContext {
  failed_delivery_metadata: Record<string, unknown> | null;
}

const LIFECYCLE_SELECT =
  "id, status, passenger_profile_id, driver_profile_id, ride_mode";
const FAILED_DELIVERY_SELECT =
  `${LIFECYCLE_SELECT}, failed_delivery_metadata`;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function contractError(method: string, field: string): Error {
  return new Error(
    `RideOperationalContextReadService.${method}: campo fora do contrato: ${field}`,
  );
}

/**
 * Fail-closed proof for lifecycle/actor decisions (onda 311B): only a proven
 * `null` row means "ride not found". A missing payload, a row for another
 * ride, or a field outside the typed contract must never authorize a cancel,
 * a transition, or a handoff as if it were the requested ride — it throws,
 * exactly like an explicit query error already did.
 */
function requireLifecycleContext(
  method: string,
  rideId: string,
  data: unknown,
): RideLifecycleContext | null {
  if (!isNonEmptyString(rideId)) throw contractError(method, "rideId");
  if (data === null) return null;
  if (typeof data !== "object" || Array.isArray(data)) {
    throw contractError(method, "data");
  }
  const row = data as Record<string, unknown>;
  if (row.id !== rideId) throw contractError(method, "id");
  if (!isNonEmptyString(row.status)) throw contractError(method, "status");
  if (!isNonEmptyString(row.passenger_profile_id)) {
    throw contractError(method, "passenger_profile_id");
  }
  if (row.driver_profile_id !== null && !isNonEmptyString(row.driver_profile_id)) {
    throw contractError(method, "driver_profile_id");
  }
  if (row.ride_mode !== null && !isNonEmptyString(row.ride_mode)) {
    throw contractError(method, "ride_mode");
  }
  return row as unknown as RideLifecycleContext;
}

function requireFailedDeliveryContext(
  rideId: string,
  data: unknown,
): FailedDeliveryOperationalContext | null {
  const base = requireLifecycleContext("getFailedDelivery", rideId, data);
  if (base === null) return null;
  const metadata = (data as Record<string, unknown>).failed_delivery_metadata;
  if (
    metadata !== null &&
    (typeof metadata !== "object" || Array.isArray(metadata))
  ) {
    throw contractError("getFailedDelivery", "failed_delivery_metadata");
  }
  return data as FailedDeliveryOperationalContext;
}

/**
 * Narrow read boundary for lifecycle/actor decisions.
 *
 * This service deliberately does not expose route, contact, proof, price or
 * other ride payload fields. UI read models and delivery/order projections own
 * those concerns separately.
 */
export class RideOperationalContextReadService {
  static async getLifecycle(
    rideId: string,
  ): Promise<RideLifecycleContext | null> {
    try {
      const { data, error } = await rideOperationalDb
        .from<RideLifecycleContext>("ride_requests")
        .select(LIFECYCLE_SELECT)
        .eq("id", rideId)
        .maybeSingle();

      if (error) throw error;
      return requireLifecycleContext("getLifecycle", rideId, data);
    } catch (error) {
      logger.error("RideOperationalContextReadService.getLifecycle", error as Error, {
        rideId,
      });
      throw error;
    }
  }

  static async getFailedDelivery(
    rideId: string,
  ): Promise<FailedDeliveryOperationalContext | null> {
    try {
      const { data, error } = await rideOperationalDb
        .from<FailedDeliveryOperationalContext>("ride_requests")
        .select(FAILED_DELIVERY_SELECT)
        .eq("id", rideId)
        .maybeSingle();

      if (error) throw error;
      return requireFailedDeliveryContext(rideId, data);
    } catch (error) {
      logger.error(
        "RideOperationalContextReadService.getFailedDelivery",
        error as Error,
        { rideId },
      );
      throw error;
    }
  }
}
