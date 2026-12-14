import { MobilityRpcService } from "./MobilityRpcService";
import {
  normalizeHandoffCandidates,
  type FailedDeliveryHandoffCandidate,
} from "./failedDeliveryHandoffCandidate";

export type { FailedDeliveryHandoffCandidate } from "./failedDeliveryHandoffCandidate";

export interface FailedDeliveryHandoffRequestResult {
  updated: true;
  rideId: string;
  targetDriverProfileId: string;
}

/**
 * Admin-side command surface for failed-delivery custody recovery.
 *
 * This service can select/request a receiver, but it never transfers custody.
 * The physical transfer remains exclusively receiver-confirmed through
 * FailedDeliveryHandoffService.accept().
 */
export class FailedDeliveryHandoffAdminService {
  static async listCandidates(
    rideId: string,
    limit = 25,
  ): Promise<FailedDeliveryHandoffCandidate[]> {
    const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 100));
    const data = await MobilityRpcService.findAvailableDriversForRide({
      rideId,
      radiusKm: 0.5,
      limit: safeLimit,
    });

    // The broker row never reaches the admin raw: distance/rating/risk/
    // policy go through the fail-closed candidate barrier (onda25).
    return normalizeHandoffCandidates(data.drivers);
  }

  static async request(
    rideId: string,
    targetDriverProfileId: string,
    notes: string,
  ): Promise<FailedDeliveryHandoffRequestResult> {
    const target = targetDriverProfileId.trim();
    const normalizedNotes = notes.trim();
    if (!target) throw new Error("Motoboy receptor e obrigatorio.");
    if (!normalizedNotes) throw new Error("Motivo operacional do handoff e obrigatorio.");

    const result = await MobilityRpcService.updateFailedDeliveryResolution({
      rideId,
      resolutionUpdate: {
        handoff_requested: true,
        handoff_driver_profile_id: target,
        resolution_status: "in_progress",
        resolution_action_notes: normalizedNotes,
      },
    });

    if (result.updated !== true) {
      throw new Error("O backend nao confirmou a solicitacao de handoff.");
    }

    return {
      updated: true,
      rideId,
      targetDriverProfileId: target,
    };
  }
}
