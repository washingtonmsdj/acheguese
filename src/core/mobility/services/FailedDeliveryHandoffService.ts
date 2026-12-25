import { RIDE_STATE } from "../core/RideStateMachine";
import { RideOperationalContextReadService } from "./RideOperationalContextReadService";
import {
  MobilityRpcService,
  type DriverOfferBrokerRow,
} from "./MobilityRpcService";
import { parseFareMoney } from "./fareMoney";
import { normalizeCoordinatePair } from "./coordinatePair";

type HandoffRideState = Awaited<
  ReturnType<typeof RideOperationalContextReadService.getFailedDelivery>
>;

export interface FailedDeliveryHandoffOffer {
  rideId: string;
  requestedAt: string;
  expiresAt: string;
  origin: string;
  destination: string;
  originLat: number;
  originLng: number;
  destinationLat: number;
  destinationLng: number;
  locationPrecision: "coarse_2dp";
  packageSize?: string | null;
  suggestedPrice: number | null;
  paymentMethod: string;
}

export interface FailedDeliveryHandoffAcceptanceResult {
  success: true;
  rideId: string;
  driverProfileId: string;
  status: typeof RIDE_STATE.IN_DELIVERY;
  acceptedAt?: string;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function isAcceptedHandoff(
  ride: HandoffRideState,
  driverProfileId: string,
): boolean {
  const metadata = ride?.failed_delivery_metadata;
  return (
    ride?.ride_mode === "motoboy" &&
    ride.status === RIDE_STATE.IN_DELIVERY &&
    ride.driver_profile_id === driverProfileId &&
    metadata?.resolution_status === "resolved" &&
    metadata?.resolution_action === "handoff_to_another_driver" &&
    metadata?.resolution_item_holder === "other_driver" &&
    metadata?.handoff_driver_profile_id === driverProfileId &&
    metadata?.handoff_acceptance_source === "authenticated_driver_accept" &&
    Boolean(nonEmptyString(metadata?.handoff_accepted_at))
  );
}

function malformedHandoffOffer(reason: string): Error {
  return new Error(
    `Oferta de transferencia de custodia fora do contrato do broker: ${reason}.`,
  );
}

/**
 * Linha comum do open board (sem `offer_kind`) nao e handoff: fora.
 * Linha que se declara handoff mas esta fora do contrato NAO e
 * descartada em silencio — descartar afirmaria "sem transferencia
 * pendente" a partir de payload quebrado (erro != vazio) e o motoboy
 * receptor nunca saberia da custodia esperando. Expirada comprovada
 * (prazo valido no passado) continua fora: nao esta pendente.
 */
function toPendingOffer(
  row: unknown,
): FailedDeliveryHandoffOffer | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw malformedHandoffOffer("linha nao e um objeto");
  }
  const offer = row as DriverOfferBrokerRow;
  if (offer.offer_kind == null) return null;
  if (offer.offer_kind !== "failed_delivery_handoff") {
    throw malformedHandoffOffer("offer_kind desconhecido");
  }
  if (offer.location_precision !== "coarse_2dp") {
    throw malformedHandoffOffer("location_precision nao comprovada");
  }

  const rideId = nonEmptyString(offer.id);
  const origin = nonEmptyString(offer.origin);
  const destination = nonEmptyString(offer.destination);
  const paymentMethod = nonEmptyString(offer.payment_method);
  if (!rideId || !origin || !destination || !paymentMethod) {
    throw malformedHandoffOffer("identidade/rota/pagamento ausentes");
  }
  if (
    offer.package_size != null &&
    typeof offer.package_size !== "string"
  ) {
    throw malformedHandoffOffer("package_size invalido");
  }

  const expiresAt = nonEmptyString(offer.handoff_request_expires_at);
  const requestedAt = nonEmptyString(offer.created_at);
  if (!expiresAt || !requestedAt) {
    throw malformedHandoffOffer("prazos ausentes");
  }

  const expiry = new Date(expiresAt).getTime();
  const requested = new Date(requestedAt).getTime();
  if (!Number.isFinite(expiry) || !Number.isFinite(requested)) {
    throw malformedHandoffOffer("prazos invalidos");
  }
  if (requested > expiry) {
    throw malformedHandoffOffer("solicitacao posterior ao prazo");
  }
  if (expiry <= Date.now()) return null;

  // Par invalido (fora do globo, NaN, meia-pareja) nao vira oferta de
  // custodia com localizacao falsa nem some em silencio: e erro.
  const originCoords = normalizeCoordinatePair(offer.origin_lat, offer.origin_lng);
  const destinationCoords = normalizeCoordinatePair(
    offer.destination_lat,
    offer.destination_lng,
  );
  if (
    originCoords.lat == null ||
    originCoords.lng == null ||
    destinationCoords.lat == null ||
    destinationCoords.lng == null
  ) {
    throw malformedHandoffOffer("coordenadas invalidas");
  }

  return {
    rideId,
    requestedAt,
    expiresAt,
    origin,
    destination,
    originLat: originCoords.lat,
    originLng: originCoords.lng,
    destinationLat: destinationCoords.lat,
    destinationLng: destinationCoords.lng,
    locationPrecision: "coarse_2dp",
    packageSize: offer.package_size,
    suggestedPrice: parseFareMoney(offer.suggested_price),
    paymentMethod,
  };
}

/**
 * Receiver-side boundary for failed-delivery physical custody handoff.
 *
 * Before acceptance the receiver is deliberately not a ride participant. The
 * only discovery surface is the targeted, privacy-redacted offer broker. A
 * bounded failed-delivery read is used only after a possibly committed
 * acceptance for idempotent recovery/read-back confirmation.
 */
export class FailedDeliveryHandoffService {
  static async listPending(
    driverProfileId: string,
    limit = 10,
  ): Promise<FailedDeliveryHandoffOffer[]> {
    const driver = driverProfileId.trim();
    if (!driver) {
      throw new Error("Perfil do motoboy receptor e obrigatorio.");
    }
    if (!Number.isFinite(limit)) {
      throw new Error("Limite de ofertas de handoff invalido.");
    }

    const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 50));
    const data = await MobilityRpcService.listDriverOffers({
      driverProfileId: driver,
      strategy: "open_board",
      limit: safeLimit,
    });

    // Payload sem a lista nao e "sem handoff": e leitura quebrada.
    if (!data || !Array.isArray(data.offers)) {
      throw malformedHandoffOffer("payload sem a lista offers");
    }

    const pending = data.offers
      .map(toPendingOffer)
      .filter((offer): offer is FailedDeliveryHandoffOffer => offer !== null);
    const seen = new Set<string>();
    for (const offer of pending) {
      if (seen.has(offer.rideId)) {
        throw malformedHandoffOffer("oferta duplicada para a mesma corrida");
      }
      seen.add(offer.rideId);
    }
    return pending;
  }

  static async accept(
    rideId: string,
    driverProfileId: string,
  ): Promise<FailedDeliveryHandoffAcceptanceResult> {
    const driver = driverProfileId.trim();
    if (!driver) {
      throw new Error("Perfil do motoboy receptor e obrigatorio.");
    }

    const pending = await this.listPending(driver, 50);
    if (!pending.some((offer) => offer.rideId === rideId)) {
      const afterPossibleCommit = await RideOperationalContextReadService
        .getFailedDelivery(rideId)
        .catch(() => null);
      if (afterPossibleCommit && isAcceptedHandoff(afterPossibleCommit, driver)) {
        return {
          success: true,
          rideId,
          driverProfileId: driver,
          status: RIDE_STATE.IN_DELIVERY,
          acceptedAt: nonEmptyString(
            afterPossibleCommit.failed_delivery_metadata?.handoff_accepted_at,
          ),
        };
      }

      throw new Error("Nao existe solicitacao de handoff ativa para este motoboy.");
    }

    let brokerError: Error | null = null;
    try {
      const result = await MobilityRpcService.acceptRideAtomic(
        rideId,
        driver,
        "exclusive_offer",
      );

      if (result.success === true) {
        const confirmed = await RideOperationalContextReadService
          .getFailedDelivery(rideId)
          .catch(() => null);
        return {
          success: true,
          rideId,
          driverProfileId: driver,
          status: RIDE_STATE.IN_DELIVERY,
          acceptedAt:
            confirmed && isAcceptedHandoff(confirmed, driver)
              ? nonEmptyString(confirmed.failed_delivery_metadata?.handoff_accepted_at)
              : undefined,
        };
      }

      brokerError = new Error(
        result.error ||
          `Handoff nao confirmado${result.reason ? `: ${result.reason}` : ""}.`,
      );
    } catch (error) {
      brokerError = error instanceof Error ? error : new Error(String(error));
    }

    // A resposta pode se perder depois do commit. Nesse caso o receptor ja e
    // participante e a evidencia persistida e a unica fonte aceita para rescue.
    const after = await RideOperationalContextReadService
      .getFailedDelivery(rideId)
      .catch(() => null);
    if (after && isAcceptedHandoff(after, driver)) {
      return {
        success: true,
        rideId,
        driverProfileId: driver,
        status: RIDE_STATE.IN_DELIVERY,
        acceptedAt: nonEmptyString(after.failed_delivery_metadata?.handoff_accepted_at),
      };
    }

    throw brokerError ?? new Error("O backend nao confirmou a transferencia de custodia.");
  }
}
