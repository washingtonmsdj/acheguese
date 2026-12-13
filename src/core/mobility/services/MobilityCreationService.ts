import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import type {
  CreateDeliveryInput,
  CreateRideInput,
} from "../core/RideOperationalTypes";
import {
  MOBILITY_CREATION_DELIVERY_NOTES_MAX_LENGTH,
  MOBILITY_CREATION_DESTINATION_MAX_LENGTH,
  MOBILITY_CREATION_OBSERVATION_MAX_LENGTH,
  MOBILITY_CREATION_ORIGIN_MAX_LENGTH,
  MOBILITY_CREATION_PACKAGE_DESCRIPTION_MAX_LENGTH,
  MOBILITY_CREATION_PAYMENT_METHOD_MAX_LENGTH,
  MOBILITY_CREATION_RECIPIENT_PHONE_MAX_LENGTH,
  assertValidDeliverySourceType,
  assertValidMobilityQuoteId,
  requireCreationRecipientName,
  resolveCreationAvailableSeats,
  resolveCreationPackageSize,
  sanitizeCreationDepartureTime,
  sanitizeCreationOptionalText,
  sanitizeCreationOptionalUuid,
} from "./mobilityCreationInput";

const FUNCTION_NAME = "mobility-create-rpc";
const SERVICE_NAME = "MobilityCreationService";

type MobilityCreateAction = "createRide" | "createDelivery";

export interface MobilityCreationReceipt {
  success: boolean;
  ride_id?: string;
  status?: string;
  quote_id?: string;
  reason?: string;
}

export class MobilityCreationService {
  private static async invoke(
    action: MobilityCreateAction,
    params: Record<string, unknown>,
  ): Promise<MobilityCreationReceipt> {
    return invokeSupabaseBroker<MobilityCreationReceipt, MobilityCreateAction>({
      action,
      functionName: FUNCTION_NAME,
      noDataMessage: "Mobility creation broker returned no receipt",
      params,
      serviceName: SERVICE_NAME,
    });
  }

  static async createRide(input: CreateRideInput): Promise<MobilityCreationReceipt> {
    // Portao da escrita (onda47): todos os valores livres sao julgados
    // no app, espelhando o contrato do broker — sujeira recusa em PT
    // antes de qualquer chamada, nunca no erro em ingles do broker.
    const quoteId = assertValidMobilityQuoteId(input.priceQuoteId);

    return this.invoke("createRide", {
      quoteId,
      origin: sanitizeCreationOptionalText(
        input.origin,
        "Origem da corrida",
        MOBILITY_CREATION_ORIGIN_MAX_LENGTH,
      ),
      destination: sanitizeCreationOptionalText(
        input.destination,
        "Destino da corrida",
        MOBILITY_CREATION_DESTINATION_MAX_LENGTH,
      ),
      availableSeats: resolveCreationAvailableSeats(input.availableSeats),
      observation: sanitizeCreationOptionalText(
        input.observation,
        "Observação",
        MOBILITY_CREATION_OBSERVATION_MAX_LENGTH,
      ),
      paymentMethod: sanitizeCreationOptionalText(
        input.paymentMethod,
        "Forma de pagamento",
        MOBILITY_CREATION_PAYMENT_METHOD_MAX_LENGTH,
      ),
      departureTime: sanitizeCreationDepartureTime(input.departureTime),
    });
  }

  static async createDelivery(
    input: CreateDeliveryInput,
  ): Promise<MobilityCreationReceipt> {
    const quoteId = assertValidMobilityQuoteId(input.priceQuoteId);
    const sourceId = sanitizeCreationOptionalUuid(
      input.sourceId,
      "Identificador da origem",
    );
    const authorizationSourceId = sanitizeCreationOptionalUuid(
      input.authorizationSourceId ?? input.sourceId,
      "Identificador de autorização",
    );

    return this.invoke("createDelivery", {
      quoteId,
      origin: sanitizeCreationOptionalText(
        input.origin,
        "Origem da entrega",
        MOBILITY_CREATION_ORIGIN_MAX_LENGTH,
      ),
      destination: sanitizeCreationOptionalText(
        input.destination,
        "Destino da entrega",
        MOBILITY_CREATION_DESTINATION_MAX_LENGTH,
      ),
      sourceType: assertValidDeliverySourceType(input.sourceType),
      sourceId,
      authorizationSourceId,
      recipientName: requireCreationRecipientName(input.recipientName),
      recipientPhone: sanitizeCreationOptionalText(
        input.recipientPhone,
        "Telefone de quem recebe",
        MOBILITY_CREATION_RECIPIENT_PHONE_MAX_LENGTH,
      ),
      deliveryNotes: sanitizeCreationOptionalText(
        input.deliveryNotes,
        "Instruções da entrega",
        MOBILITY_CREATION_DELIVERY_NOTES_MAX_LENGTH,
      ),
      packageDescription: sanitizeCreationOptionalText(
        input.packageDescription,
        "Descrição do pacote",
        MOBILITY_CREATION_PACKAGE_DESCRIPTION_MAX_LENGTH,
      ),
      packageSize: resolveCreationPackageSize(input.packageSize),
      observation: sanitizeCreationOptionalText(
        input.observation,
        "Observação",
        MOBILITY_CREATION_OBSERVATION_MAX_LENGTH,
      ),
      paymentMethod: sanitizeCreationOptionalText(
        input.paymentMethod,
        "Forma de pagamento",
        MOBILITY_CREATION_PAYMENT_METHOD_MAX_LENGTH,
      ),
      departureTime: sanitizeCreationDepartureTime(input.departureTime),
    });
  }
}
