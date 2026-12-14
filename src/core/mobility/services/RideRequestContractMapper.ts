import type { Tables } from "@/integrations/supabase";
import {
  LEGACY_CLOSED_RIDE_STATUSES,
  LEGACY_UNRESOLVED_OPEN_RIDE_STATUSES,
  toCanonicalRideState,
} from "../core/RideLifecycleStatus";
import type { RideRequest } from "../types/types";
import { parseFareMoney } from "./fareMoney";
import { normalizeCoordinatePair } from "./coordinatePair";

export type RideRequestContractSource = Pick<
  Tables<"ride_requests">,
  | "id"
  | "passenger_profile_id"
  | "driver_profile_id"
  | "source_id"
  | "source_type"
  | "ride_mode"
  | "origin"
  | "destination"
  | "origin_lat"
  | "origin_lng"
  | "destination_lat"
  | "destination_lng"
  | "status"
  | "suggested_price"
  | "final_price"
  | "driver_assigned_at"
  | "passenger_boarded_at"
  | "payment_method"
  | "departure_time"
  | "observation"
  | "driver_accepted_at"
  | "started_at"
  | "completed_at"
  | "passenger_confirmed_at"
  | "cancelled_at"
  | "created_at"
  | "updated_at"
>;


const UNRESOLVED_COMPATIBILITY_STATUSES: readonly string[] = [
  ...LEGACY_UNRESOLVED_OPEN_RIDE_STATUSES,
  ...LEGACY_CLOSED_RIDE_STATUSES,
];

function normalizeRideStatus(
  status: string | null | undefined,
): RideRequest["status"] {
  const canonical = toCanonicalRideState(status);
  if (canonical) return canonical;

  if (status && UNRESOLVED_COMPATIBILITY_STATUSES.includes(status)) {
    return status as RideRequest["status"];
  }

  // Fail-closed: status desconhecido nunca vira corrida aberta/acionável.
  return "failed";
}

function normalizeRideMode(
  rideMode: string | null | undefined,
): RideRequest["ride_mode"] {
  if (rideMode === "ride" || rideMode === "motoboy") return rideMode;
  return null;
}

function normalizeRideSourceType(
  sourceType: string | null | undefined,
): RideRequest["source_type"] {
  if (
    sourceType === "passenger" ||
    sourceType === "business" ||
    sourceType === "gastronomy" ||
    sourceType === "service"
  ) {
    return sourceType;
  }

  // Fail-closed: origem fora do contrato nunca casa com contexto nenhum.
  return null;
}

export function toRideRequestContract(ride: RideRequestContractSource): RideRequest {
  const rideMode = normalizeRideMode(ride.ride_mode);
  const originAddress = ride.origin ?? "";
  const destinationAddress = ride.destination ?? "";
  // Fail-closed (onda20): par fora do globo/NaN/meia-pareja vira ausencia
  // (null), nunca a coordenada inventada 0,0 do `?? 0` anterior.
  const originCoords = normalizeCoordinatePair(ride.origin_lat, ride.origin_lng);
  const destinationCoords = normalizeCoordinatePair(
    ride.destination_lat,
    ride.destination_lng,
  );

  return {
    id: ride.id,
    passenger_profile_id: ride.passenger_profile_id,
    driver_profile_id: ride.driver_profile_id ?? undefined,
    source_id: ride.source_id ?? null,
    source_type: normalizeRideSourceType(ride.source_type),
    ride_mode: rideMode,
    type:
      rideMode === "motoboy"
        ? "delivery"
        : rideMode === "ride"
          ? "ride"
          : null,
    origin: ride.origin ?? null,
    destination: ride.destination ?? null,
    pickup_address: originAddress || null,
    dropoff_address: destinationAddress || null,
    origin_address: originAddress,
    destination_address: destinationAddress,
    origin_lat: originCoords.lat,
    origin_lng: originCoords.lng,
    destination_lat: destinationCoords.lat,
    destination_lng: destinationCoords.lng,
    status: normalizeRideStatus(ride.status),
    estimated_price: parseFareMoney(ride.suggested_price) ?? undefined,
    suggested_price: parseFareMoney(ride.suggested_price) ?? undefined,
    final_price: parseFareMoney(ride.final_price) ?? undefined,
    // Sem share_token/share_expires_at/share_is_active nem carimbos
    // driver_on_the_way_at/driver_arrived_at: o contrato RideRequest
    // os proibe expressamente (compartilhamento vive em ride_shares;
    // carimbos sem coluna nao se fabricam — onda12). Emiti-los aqui
    // era resquicio pre-contrato e quebrava o tsc (TS2353).
    driver_assigned_at: ride.driver_assigned_at ?? null,
    passenger_on_board_at: ride.passenger_boarded_at ?? null,
    payment_method: ride.payment_method ?? "",
    departure_time: ride.departure_time ?? null,
    observation: ride.observation ?? null,
    payment_status: "pending",
    accepted_at: ride.driver_accepted_at ?? null,
    started_at: ride.started_at ?? null,
    completed_at: ride.completed_at ?? null,
    passenger_confirmed: ride.passenger_confirmed_at != null,
    passenger_confirmed_at: ride.passenger_confirmed_at ?? null,
    cancelled_at: ride.cancelled_at ?? null,
    created_at: ride.created_at,
    updated_at: ride.updated_at,
  };
}

export type RideDeliveryGuardContextSource = {
  ride_mode: string | null | undefined;
  source_type: string | null | undefined;
  source_id: string | null | undefined;
};

/**
 * Projecao minima do portao das acoes de entrega (onda entregas-13):
 * a consulta de guarda le so ride_mode/source_type/source_id, e a
 * decisao precisa dos MESMOS normalizadores fail-closed do contrato
 * completo — modo ou origem fora do contrato viram null (nunca casam
 * com motoboy nem com a origem do contexto) e source_id ausente vira
 * null, como em toRideRequestContract.
 */
export function toRideDeliveryGuardContext(
  row: RideDeliveryGuardContextSource,
): Pick<RideRequest, "ride_mode" | "source_type" | "source_id"> {
  return {
    ride_mode: normalizeRideMode(row.ride_mode),
    source_type: normalizeRideSourceType(row.source_type),
    source_id: row.source_id ?? null,
  };
}
