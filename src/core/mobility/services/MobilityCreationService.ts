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

const INVALID_RECEIPT_MESSAGE =
  "Recibo de criação da mobilidade inválido: a criação não foi comprovada.";

function optionalReceiptText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(INVALID_RECEIPT_MESSAGE);
  }
  return value.trim();
}

/**
 * O recibo do broker é a única prova de que a corrida/entrega nasceu
 * (onda312b). Antes ele era repassado como veio: os consumidores só
 * conferiam `success === true` e `ride_id` truthy, então `ride_id`
 * em branco, número ou objeto virava "Corrida solicitada!" sobre um
 * id que não existe, e recibo de OUTRA cotação (resposta trocada/
 * velha) provava esta criação. Sucesso só com ride_id textual não
 * vazio e, quando o recibo traz quote_id, ele tem de ser a cotação
 * pedida; status/reason fora do tipo invalidam o recibo inteiro.
 * Falha provada (`success: false`) continua falha, com o motivo.
 */
function proveCreationReceipt(
  raw: unknown,
  expectedQuoteId: string,
): MobilityCreationReceipt {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(INVALID_RECEIPT_MESSAGE);
  }
  const receipt = raw as Record<string, unknown>;
  if (typeof receipt.success !== "boolean") {
    throw new Error(INVALID_RECEIPT_MESSAGE);
  }
  const quoteId = optionalReceiptText(receipt.quote_id);
  if (quoteId !== undefined && quoteId !== expectedQuoteId) {
    throw new Error(INVALID_RECEIPT_MESSAGE);
  }
  const rideId = optionalReceiptText(receipt.ride_id);
  if (receipt.success && rideId === undefined) {
    throw new Error(INVALID_RECEIPT_MESSAGE);
  }
  const status = optionalReceiptText(receipt.status);
  const reason = optionalReceiptText(receipt.reason);
  return {
    success: receipt.success,
    ...(rideId !== undefined ? { ride_id: rideId } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(quoteId !== undefined ? { quote_id: quoteId } : {}),
    ...(reason !== undefined ? { reason } : {}),
  };
}

export class MobilityCreationService {
  private static async invoke(
    action: MobilityCreateAction,
    params: Record<string, unknown>,
    expectedQuoteId: string,
  ): Promise<MobilityCreationReceipt> {
    const raw = await invokeSupabaseBroker<unknown, MobilityCreateAction>({
      action,
      functionName: FUNCTION_NAME,
      noDataMessage: "Mobility creation broker returned no receipt",
      params,
      serviceName: SERVICE_NAME,
    });
    return proveCreationReceipt(raw, expectedQuoteId);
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
    }, quoteId);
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
    }, quoteId);
  }
}
