import {
  invokeSupabaseBroker,
  type SupabaseBrokerClient,
} from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import {
  sanitizeProofOfDelivery,
  sanitizeTransitionReason,
} from "./rideTransitionInput";
import {
  sanitizeDriverAvailabilityInput,
  sanitizeDriverLocationInput,
} from "./driverLocationInput";
import type { DispatchStrategy } from "../types/dispatch.types";
import type {
  FailedDeliveryMetadata,
  FailedDeliveryResolutionUpdate,
} from "../types/FailedDeliveryMetadata";

type MobilityRpcAction =
  | "createDriverProfile"
  | "ensureAdminDriverProfile"
  | "acceptRide"
  | "adminRedispatch"
  | "confirmPassengerCompletion"
  | "transitionRideState"
  | "transitionDeliveryState"
  | "updateFailedDeliveryResolution"
  | "updateDriverAvailability"
  | "updateDriverLocation"
  | "listDriverOffers"
  | "findAvailableDriversForRide"
  | "reconcileStaleDriverAvailability";

export interface DriverAvailabilityBrokerData {
  success?: boolean;
  reason?: string;
  error?: string;
  availability?: Record<string, unknown>;
}

export interface DriverLocationBrokerData {
  success?: boolean;
  reason?: string;
  error?: string;
  location?: Record<string, unknown>;
}

/**
 * Browser-facing PRE-ACCEPT offer row.
 *
 * G69 intentionally excludes requester/source ids and requester-controlled free
 * text. Exact addresses never belong here; route labels/coordinates are coarse.
 */
export interface DriverOfferBrokerRow {
  id: string;
  origin: string;
  destination: string;
  origin_lat: number | null;
  origin_lng: number | null;
  destination_lat: number | null;
  destination_lng: number | null;
  location_precision: "coarse_2dp";
  suggested_price: number;
  payment_method: string;
  created_at: string;
  driver_assigned_at: string | null;
  scheduled_for: string | null;
  ride_mode: string | null;
  driver_profile_id: string | null;
  package_size: string | null;
  source_type: string | null;
  status: string;
  risk_level: string | null;
  dispatch_policy: string | null;
  offer_kind?: "failed_delivery_handoff";
  handoff_from_driver_profile_id?: string | null;
  handoff_request_expires_at?: string | null;
}

export interface DriverOffersBrokerData {
  offers: DriverOfferBrokerRow[];
}

export interface AvailableDriverBrokerRow {
  profile_id: string;
  distance_km: number;
  rating: number | null;
  current_lat: number;
  current_lng: number;
  last_seen_at: string;
  risk_level: string | null;
  dispatch_policy: string | null;
}

export interface AvailableDriversBrokerData {
  drivers: AvailableDriverBrokerRow[];
}

export interface StaleDriverAvailabilityBrokerData {
  markedOffline?: number;
  staleBusy?: number;
  cutoff?: string;
}

export interface AcceptRideAtomicBrokerData {
  success?: boolean;
  reason?: string;
  error?: string;
}

export interface AdminRedispatchBrokerData {
  success?: boolean;
  reason?: string;
  ride_id?: string;
  from_state?: string;
  to_state?: string;
  driver_profile_id?: string;
}

export interface FailedDeliveryResolutionBrokerData {
  updated: boolean;
  ride_id: string;
  resolution_status?: string | null;
  retry_reopened?: boolean;
  already_applied?: boolean;
  status?: string | null;
  driver_profile_id?: string | null;
}

const FUNCTION_NAME = "mobility-rpc";
const SERVICE_NAME = "MobilityRpcService";

export interface DriverProfileCreationReceipt {
  success: boolean;
  data?: { profile_id: string; handle: string };
  error?: string;
}

function invalidDriverProfileReceipt(detail: string): Error {
  return new Error(
    `Recibo de criação do perfil de motorista inválido: ${detail}. ` +
      "O cadastro não foi confirmado; tente novamente.",
  );
}

/**
 * O recibo do broker é a única prova de que o perfil nasceu — e o
 * consumidor envia os documentos (CNH/CRLV) para `data.profile_id` e
 * afirma "Cadastro criado" a partir dele. Recibo fora do contrato
 * (success não-booleano, profile_id/handle ausentes ou de outro
 * handle) nunca vira sucesso: lança erro. Falha provada
 * (`success: false` + motivo textual) continua retornando como falha.
 */
function proveDriverProfileCreationReceipt(
  raw: unknown,
  expectedHandle: string,
): DriverProfileCreationReceipt {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw invalidDriverProfileReceipt("resposta sem recibo");
  }
  const receipt = raw as Record<string, unknown>;
  if (typeof receipt.success !== "boolean") {
    throw invalidDriverProfileReceipt("success fora do tipo");
  }
  if (
    receipt.error !== undefined &&
    receipt.error !== null &&
    typeof receipt.error !== "string"
  ) {
    throw invalidDriverProfileReceipt("error fora do tipo");
  }
  if (!receipt.success) {
    const error =
      typeof receipt.error === "string" && receipt.error.trim()
        ? receipt.error.trim()
        : undefined;
    return error ? { success: false, error } : { success: false };
  }
  const data = receipt.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw invalidDriverProfileReceipt("sucesso sem dados do perfil");
  }
  const { profile_id: profileId, handle } = data as Record<string, unknown>;
  if (typeof profileId !== "string" || !profileId.trim()) {
    throw invalidDriverProfileReceipt("profile_id ausente ou inválido");
  }
  if (typeof handle !== "string" || !handle.trim()) {
    throw invalidDriverProfileReceipt("handle ausente ou inválido");
  }
  if (handle.trim().toLowerCase() !== expectedHandle.trim().toLowerCase()) {
    throw invalidDriverProfileReceipt("handle divergente do solicitado");
  }
  return {
    success: true,
    data: { profile_id: profileId.trim(), handle: handle.trim() },
  };
}

export class MobilityRpcService {
  private static async invoke<T>(
    action: MobilityRpcAction,
    params: Record<string, unknown> = {},
    client?: SupabaseBrokerClient,
  ): Promise<T> {
    return invokeSupabaseBroker<T, MobilityRpcAction>({
      action,
      client,
      functionName: FUNCTION_NAME,
      noDataMessage: "Mobility broker returned no data",
      params,
      serviceName: SERVICE_NAME,
    });
  }

  static async createDriverProfile(input: {
    handle: string;
    displayName: string;
    avatarUrl?: string | null;
    bio?: string | null;
    extensionData: Record<string, unknown>;
  }): Promise<DriverProfileCreationReceipt> {
    if (typeof input.handle !== "string" || !input.handle.trim()) {
      throw invalidDriverProfileReceipt("handle solicitado ausente");
    }
    const raw = await this.invoke<unknown>("createDriverProfile", input);
    return proveDriverProfileCreationReceipt(raw, input.handle);
  }

  static async ensureAdminDriverProfile(): Promise<{
    success: boolean;
    data?: Record<string, unknown>;
    error?: string;
  }> {
    return this.invoke("ensureAdminDriverProfile");
  }

  static async transitionRideState(input: {
    rideId: string;
    expectedFromState: string;
    toState: string;
    actorProfileId: string;
    reason?: string;
  }): Promise<{
    updated: boolean;
    ride_id: string;
    from_state: string;
    to_state: string;
  }> {
    return this.invoke("transitionRideState", {
      rideId: input.rideId,
      expectedFromState: input.expectedFromState,
      toState: input.toState,
      actorProfileId: input.actorProfileId,
      reason: sanitizeTransitionReason(input.reason) ?? "",
    });
  }

  static async transitionDeliveryState(input: {
    rideId: string;
    expectedFromState: string;
    command: "confirm_pickup" | "confirm_delivery" | "fail_delivery";
    actorProfileId: string;
    reason?: string;
    proofOfDelivery?: {
      photo_url?: string;
      code?: string;
      observation?: string;
    };
    failedDeliveryMetadata?: FailedDeliveryMetadata;
  }): Promise<{
    updated: boolean;
    ride_id: string;
    from_state: string;
    to_state: string;
  }> {
    return this.invoke("transitionDeliveryState", {
      rideId: input.rideId,
      expectedFromState: input.expectedFromState,
      command: input.command,
      actorProfileId: input.actorProfileId,
      reason: sanitizeTransitionReason(input.reason) ?? "",
      // A prova só é lida pelo broker no confirm_delivery — é lá que o
      // juiz da onda48 espelha o contrato da RPC atômica (chaves, tetos e
      // ao menos um campo provado) antes da viagem.
      proofOfDelivery:
        input.command === "confirm_delivery"
          ? sanitizeProofOfDelivery(input.proofOfDelivery)
          : (input.proofOfDelivery ?? null),
      failedDeliveryMetadata: input.failedDeliveryMetadata ?? null,
    });
  }

  static async updateFailedDeliveryResolution(input: {
    rideId: string;
    resolutionUpdate: FailedDeliveryResolutionUpdate;
  }): Promise<FailedDeliveryResolutionBrokerData> {
    return this.invoke<FailedDeliveryResolutionBrokerData>(
      "updateFailedDeliveryResolution",
      {
        rideId: input.rideId,
        resolutionUpdate: input.resolutionUpdate,
      },
    );
  }

  static async acceptRideAtomic(
    rideId: string,
    driverProfileId: string,
    strategy: DispatchStrategy,
  ): Promise<AcceptRideAtomicBrokerData> {
    return this.invoke<AcceptRideAtomicBrokerData>("acceptRide", {
      rideId,
      driverProfileId,
      strategy,
    });
  }

  static async adminRedispatch(
    rideId: string,
    reason: string,
  ): Promise<AdminRedispatchBrokerData> {
    return this.invoke<AdminRedispatchBrokerData>("adminRedispatch", {
      rideId,
      reason: sanitizeTransitionReason(reason) ?? "",
    });
  }

  static async confirmPassengerCompletion(rideId: string): Promise<{
    success: boolean;
    reason?: string;
    ride_id?: string;
    passenger_confirmed_at?: string;
  }> {
    return this.invoke("confirmPassengerCompletion", { rideId });
  }

  static async updateDriverAvailability(
    input: {
      driverProfileId: string;
      availabilityAction:
        | "go_online"
        | "go_offline"
        | "set_available"
        | "pause_available"
        | "heartbeat";
      rideMode?: "ride" | "motoboy";
      lat?: number;
      lng?: number;
    },
    client?: SupabaseBrokerClient,
  ): Promise<DriverAvailabilityBrokerData> {
    // O juiz da onda49 espelha o contrato do broker (acao/modo em
    // conjunto fechado, par de coordenadas como unidade, par obrigatorio
    // no set_available) antes da viagem — valor sem prova nao cruza.
    const proven = sanitizeDriverAvailabilityInput(input);
    return this.invoke<DriverAvailabilityBrokerData>(
      "updateDriverAvailability",
      {
        driverProfileId: proven.driverProfileId,
        availabilityAction: proven.availabilityAction,
        rideMode: proven.rideMode,
        lat: proven.lat,
        lng: proven.lng,
      },
      client,
    );
  }

  static async updateDriverLocation(
    input: {
      driverProfileId: string;
      lat: number;
      lng: number;
      accuracy?: number;
      heading?: number;
      speed?: number;
      altitude?: number;
    },
    client?: SupabaseBrokerClient,
  ): Promise<DriverLocationBrokerData> {
    // O juiz da onda49 espelha o contrato do broker (par finito no
    // globo, telemetria opcional nas faixas) antes da viagem — posicao
    // sem prova recusa em PT e telemetria sem prova viaja como ausencia.
    const proven = sanitizeDriverLocationInput(input);
    return this.invoke<DriverLocationBrokerData>(
      "updateDriverLocation",
      {
        driverProfileId: proven.driverProfileId,
        lat: proven.lat,
        lng: proven.lng,
        accuracy: proven.accuracy,
        heading: proven.heading,
        speed: proven.speed,
        altitude: proven.altitude,
      },
      client,
    );
  }

  static async listDriverOffers(input: {
    driverProfileId: string;
    strategy: DispatchStrategy;
    limit?: number;
    minPrice?: number;
    maxPrice?: number;
    packageSizes?: string[];
    sortBy?: "created_at" | "suggested_price" | "departure_time";
    ascending?: boolean;
  }): Promise<DriverOffersBrokerData> {
    return this.invoke<DriverOffersBrokerData>("listDriverOffers", {
      driverProfileId: input.driverProfileId,
      strategy: input.strategy,
      limit: input.limit,
      minPrice: input.minPrice,
      maxPrice: input.maxPrice,
      packageSizes: input.packageSizes,
      sortBy: input.sortBy,
      ascending: input.ascending,
    });
  }

  static async findAvailableDriversForRide(input: {
    rideId: string;
    radiusKm?: number;
    limit?: number;
  }): Promise<AvailableDriversBrokerData> {
    return this.invoke<AvailableDriversBrokerData>(
      "findAvailableDriversForRide",
      {
        rideId: input.rideId,
        radiusKm: input.radiusKm,
        limit: input.limit,
      },
    );
  }

  static async reconcileStaleDriverAvailability(
    thresholdMinutes: number,
  ): Promise<StaleDriverAvailabilityBrokerData> {
    return this.invoke<StaleDriverAvailabilityBrokerData>(
      "reconcileStaleDriverAvailability",
      { thresholdMinutes },
    );
  }
}
