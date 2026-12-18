import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import type { TrackingPosition } from "@/core/tracking";

export interface RideScopedTrackingAccess {
  trackingAllowed: boolean;
  driverProfileId: string | null;
  rideStatus: string;
  position: TrackingPosition | null;
}

export interface RideTrackingAccessResult {
  success: boolean;
  data?: RideScopedTrackingAccess;
  error?: string;
}

type RideTrackingRpcPayload = {
  tracking_allowed?: unknown;
  driver_profile_id?: unknown;
  ride_status?: unknown;
  location?: unknown;
};

type RideTrackingLocationPayload = {
  latitude?: unknown;
  longitude?: unknown;
  accuracy?: unknown;
  heading?: unknown;
  speed?: unknown;
  timestamp?: unknown;
};

type RpcError = { message?: string | null } | null;
type RideTrackingRpcClient = {
  rpc<T = unknown>(
    functionName: string,
    args: Record<string, unknown>,
  ): Promise<{ data: T | null; error: RpcError }>;
};

const trackingRpc = supabase as unknown as RideTrackingRpcClient;

function optionalBoundedNumber(
  value: unknown,
  min: number,
  max: number,
): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
    ? value
    : undefined;
}

function parsePosition(value: unknown): TrackingPosition | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const raw = value as RideTrackingLocationPayload;
  // Fail-closed: posicao sem precisao provada ou com timestamp ilegivel
  // nao e posicao rastreavel. accuracy ausente/invalida virava 0
  // (precisao perfeita inventada) e qualquer string passava como
  // timestamp, quebrando a avaliacao de frescor a jusante.
  const accuracy = optionalBoundedNumber(
    raw.accuracy,
    0,
    Number.POSITIVE_INFINITY,
  );
  if (
    typeof raw.latitude !== "number" ||
    !Number.isFinite(raw.latitude) ||
    Math.abs(raw.latitude) > 90 ||
    typeof raw.longitude !== "number" ||
    !Number.isFinite(raw.longitude) ||
    Math.abs(raw.longitude) > 180 ||
    accuracy === undefined ||
    typeof raw.timestamp !== "string" ||
    !Number.isFinite(Date.parse(raw.timestamp))
  ) {
    return null;
  }

  return {
    latitude: raw.latitude,
    longitude: raw.longitude,
    accuracy,
    // Campos opcionais sujos sao descartados, nao exibidos como fato.
    heading: optionalBoundedNumber(raw.heading, 0, 360),
    speed: optionalBoundedNumber(raw.speed, 0, Number.POSITIVE_INFINITY),
    timestamp: raw.timestamp,
  };
}

function cleanId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Passenger/ride-facing precise tracking access.
 *
 * The caller supplies only a ride id. Participant authorization, driver
 * binding and lifecycle eligibility are derived in Postgres by
 * mobility_get_driver_location_for_ride. This is intentionally separate from
 * TrackingService.getCurrentPosition(driverProfileId), which remains useful for
 * driver self-observation and non-passenger operational tooling.
 */
export class RideTrackingAccessService {
  static async getDriverPositionForRide(
    rideId: string,
  ): Promise<RideTrackingAccessResult> {
    try {
      const { data, error } = await trackingRpc.rpc<RideTrackingRpcPayload>(
        "mobility_get_driver_location_for_ride",
        { p_ride_id: rideId },
      );

      if (error) {
        throw new Error(error.message || "Ride tracking access denied");
      }
      if (!data || typeof data.tracking_allowed !== "boolean") {
        throw new Error("Invalid ride tracking access response");
      }

      // Fail-closed na fronteira: acesso negado nunca carrega posicao
      // nem identidade do motoboy/motorista, mesmo se o payload do
      // servidor vier inconsistente. Quem chama nao precisa lembrar
      // de descartar — o servico nao entrega o que foi negado.
      const allowed = data.tracking_allowed === true;
      return {
        success: true,
        data: {
          trackingAllowed: allowed,
          driverProfileId: allowed ? cleanId(data.driver_profile_id) : null,
          rideStatus: cleanId(data.ride_status) ?? "unknown",
          position: allowed ? parsePosition(data.location) : null,
        },
      };
    } catch (error) {
      logger.error("RideTrackingAccessService.getDriverPositionForRide", error as Error, {
        rideId,
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Ride tracking access unavailable",
      };
    }
  }
}
