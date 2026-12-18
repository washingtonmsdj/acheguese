import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 * RIDE DISPATCH SERVICE - Aceite de Corridas
 *
 * O auto-dispatch/assignment pertence ao backend server-side
 * (Database Webhook -> auto-dispatch-ride -> RPCs atomicas).
 * Este service de browser mantem somente o aceite autenticado do motorista.
 */

import { logger } from "@/shared/utils/logger";
import { RIDE_STATE, RideStateMachine } from "./RideStateMachine";
import { toCanonicalRideState } from "./RideLifecycleStatus";
import { getActiveRideByDriverProfile } from "../services/mobility.queries";
import { getDriverOfferCapabilities } from "../services/MobilityServiceDriverQueries";
import { MobilityRpcService } from "../services/MobilityRpcService";
import { RideOperationalContextReadService } from "../services/RideOperationalContextReadService";
import { resolveDriverEligibilityBlocks } from "./driverEligibilityPolicy";

interface AcceptResult {
  success: boolean;
  rideId?: string;
  error?: string;
  reason?:
    | "already_accepted"
    | "invalid_state"
    | "driver_busy"
    | "driver_not_eligible"
    | "expired"
    | "unknown";
}

function mapAtomicAcceptReason(reason?: string): AcceptResult["reason"] {
  switch (reason) {
    case "already_accepted":
    case "not_assigned":
    case "already_assigned":
      return "already_accepted";
    case "invalid_state":
      return "invalid_state";
    case "driver_busy":
      return "driver_busy";
    case "not_eligible":
    case "invalid_ride_mode":
      return "driver_not_eligible";
    case "expired":
      return "expired";
    default:
      return "unknown";
  }
}

export class RideDispatchService {
  /**
   * Motorista aceita corrida.
   *
   * Os prechecks abaixo existem somente para feedback rapido de UX.
   * A autoridade final pertence ao broker mobility-rpc, que chama
   * mobility_accept_ride_atomic. O backend revalida estado, elegibilidade,
   * disponibilidade, concorrencia e expiracao antes de efetivar o aceite.
   */
  static async acceptRide(
    rideId: string,
    driverProfileId: string,
  ): Promise<AcceptResult> {
    try {
      const ride = await RideOperationalContextReadService.getLifecycle(rideId);

      if (!ride) {
        return { success: false, error: "Ride not found", reason: "unknown" };
      }

      // Canonicaliza alias legado (pending/accepted/...) na fronteira de
      // leitura; status sem significado canônico é fail-closed, nunca cast.
      const currentState = toCanonicalRideState(ride.status);

      if (!currentState || !RideStateMachine.canDriverAccept(currentState)) {
        return {
          success: false,
          error: `Cannot accept ride in state: ${ride.status}`,
          reason: "invalid_state",
        };
      }

      if (ride.driver_profile_id !== driverProfileId) {
        // Sem motorista atribuido nao e "aceita por outro": estado
        // afirmado exige fonte. Atribuida a outro, sim, e already_accepted.
        return ride.driver_profile_id
          ? {
              success: false,
              error: "Ride assigned to another driver",
              reason: "already_accepted" as const,
            }
          : {
              success: false,
              error: "Ride is not assigned to this driver",
              reason: "invalid_state" as const,
            };
      }

      // ride_mode desconhecido nao cai em nenhum portao de capacidade:
      // fail-closed em vez de cast. Ausente mantem o padrao historico ride.
      if (
        ride.ride_mode != null &&
        ride.ride_mode !== "ride" &&
        ride.ride_mode !== "motoboy"
      ) {
        return {
          success: false,
          error: `Cannot accept ride in mode: ${ride.ride_mode}`,
          reason: "invalid_state",
        };
      }
      const rideMode = ride.ride_mode === "motoboy" ? "motoboy" : "ride";
      const capabilities = await getDriverOfferCapabilities(driverProfileId);
      if (!capabilities) {
        return {
          success: false,
          error: "Driver profile not found",
          reason: "driver_not_eligible",
        };
      }

      if (
        resolveDriverEligibilityBlocks(capabilities, { mode: rideMode })
          .length > 0
      ) {
        return {
          success: false,
          error: "Driver is not eligible for this ride",
          reason: "driver_not_eligible",
        };
      }

      const activeRide = await getActiveRideByDriverProfile(
        driverProfileId,
        [
          RIDE_STATE.DRIVER_ASSIGNED,
          RIDE_STATE.DRIVER_ACCEPTED,
          RIDE_STATE.DRIVER_ARRIVING,
          RIDE_STATE.PASSENGER_BOARDED,
          RIDE_STATE.IN_PROGRESS,
          RIDE_STATE.PICKUP_CONFIRMED,
          RIDE_STATE.IN_DELIVERY,
          RIDE_STATE.DELIVERED,
        ],
        rideId,
      );

      if (activeRide) {
        return {
          success: false,
          error: "Driver already has active ride",
          reason: "driver_busy",
        };
      }

      const result = await MobilityRpcService.acceptRideAtomic(
        rideId,
        driverProfileId,
        "exclusive_offer",
      );

      if (result.success !== true) {
        return {
          success: false,
          error: result.error || "Ride acceptance was not applied",
          reason: mapAtomicAcceptReason(result.reason),
        };
      }

      return { success: true, rideId };
    } catch (error) {
      logger.error("RideDispatchService.acceptRide", error as Error, {
        rideId,
        driverProfileId,
      });
      return {
        success: false,
        error: extractErrorMessage(error),
        reason: "unknown",
      };
    }
  }
}
