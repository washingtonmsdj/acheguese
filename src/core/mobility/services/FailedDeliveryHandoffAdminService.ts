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

function requireRideId(rideId: string): string {
  const normalized = typeof rideId === "string" ? rideId.trim() : "";
  if (!normalized) throw new Error("Corrida da entrega e obrigatoria.");
  return normalized;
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
    const normalizedRideId = requireRideId(rideId);
    if (!Number.isFinite(limit)) {
      throw new Error("Limite de candidatos invalido.");
    }
    const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 100));
    const data = await MobilityRpcService.findAvailableDriversForRide({
      rideId: normalizedRideId,
      radiusKm: 0.5,
      limit: safeLimit,
    });

    // Erro != vazio: sem payload/lista comprovados nao existe "nenhum
    // candidato" — a normalizacao converteria null em [] em silencio.
    if (!data || !Array.isArray(data.drivers)) {
      throw new Error("O backend nao retornou a lista de candidatos do handoff.");
    }

    // The broker row never reaches the admin raw: distance/rating/risk/
    // policy go through the fail-closed candidate barrier (onda25).
    return normalizeHandoffCandidates(data.drivers);
  }

  static async request(
    rideId: string,
    targetDriverProfileId: string,
    notes: string,
  ): Promise<FailedDeliveryHandoffRequestResult> {
    const normalizedRideId = requireRideId(rideId);
    const target = targetDriverProfileId.trim();
    const normalizedNotes = notes.trim();
    if (!target) throw new Error("Motoboy receptor e obrigatorio.");
    if (!normalizedNotes) throw new Error("Motivo operacional do handoff e obrigatorio.");

    const result = await MobilityRpcService.updateFailedDeliveryResolution({
      rideId: normalizedRideId,
      resolutionUpdate: {
        handoff_requested: true,
        handoff_driver_profile_id: target,
        resolution_status: "in_progress",
        resolution_action_notes: normalizedNotes,
      },
    });

    // Sucesso nunca falso: `updated` so prova algo se for DESTA corrida e,
    // quando o broker ecoa o status, se a resolucao ficou em andamento.
    if (
      !result ||
      result.updated !== true ||
      result.ride_id !== normalizedRideId ||
      (result.resolution_status != null &&
        result.resolution_status !== "in_progress")
    ) {
      throw new Error("O backend nao confirmou a solicitacao de handoff.");
    }

    return {
      updated: true,
      rideId: normalizedRideId,
      targetDriverProfileId: target,
    };
  }
}
