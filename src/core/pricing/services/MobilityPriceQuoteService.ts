import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { isValidUUID } from "@/shared/utils/validation";

export type MobilityPriceQuoteMode = "ride" | "motoboy";

export interface MobilityPriceQuote {
  quote_id: string;
  mode: MobilityPriceQuoteMode;
  amount: number;
  currency: "BRL";
  distance_meters: number;
  duration_seconds: number;
  expires_at: string;
  pricing_rule_id: string;
  quote_engine_version: string;
}

export interface MobilityPriceQuoteInput {
  passengerProfileId: string;
  mode: MobilityPriceQuoteMode;
  pickupAddressId: string;
  dropoffAddressId: string;
}

const FUNCTION_NAME = "mobility-pricing-rpc";
const SERVICE_NAME = "MobilityPriceQuoteService";

// Tetos espelhados do broker `mobility-pricing-rpc`
// (calculateAuthoritativeRoute): rota fora disso nunca é cotação
// comercial válida, venha de onde vier a resposta.
export const MOBILITY_QUOTE_MAX_DISTANCE_METERS = 2_000_000;
export const MOBILITY_QUOTE_MAX_DURATION_SECONDS = 172_800;

const INVALID_REQUEST_MESSAGE =
  "Cotação de preço da mobilidade inválida ou ausente.";
const INVALID_QUOTE_MESSAGE =
  "Mobility pricing broker returned an invalid quote";

function requireUuid(value: unknown): string {
  if (typeof value !== "string" || !isValidUUID(value.trim())) {
    throw new Error(INVALID_REQUEST_MESSAGE);
  }
  return value.trim();
}

/**
 * Portão do pedido (onda287b): mode fora do conjunto fechado e ids
 * não-UUID morriam no broker com erro em inglês ("Invalid mode",
 * "Invalid passengerProfileId") exibido cru. Recusa em PT antes de
 * qualquer chamada, espelhando parseQuoteParams do broker.
 */
function sanitizeQuoteInput(
  input: MobilityPriceQuoteInput,
): MobilityPriceQuoteInput {
  if (input.mode !== "ride" && input.mode !== "motoboy") {
    throw new Error(INVALID_REQUEST_MESSAGE);
  }
  return {
    passengerProfileId: requireUuid(input.passengerProfileId),
    mode: input.mode,
    pickupAddressId: requireUuid(input.pickupAddressId),
    dropoffAddressId: requireUuid(input.dropoffAddressId),
  };
}

/**
 * Juiz da resposta (onda287b): a cotação é a promessa de preço que o
 * passageiro vê e que a criação consome — resposta contraditória não
 * pode virar promessa. Antes passavam: cotação já expirada ou com
 * `expires_at` ilegível (só se conferia presença), mode divergente do
 * pedido (cotação de corrida consumida como entrega e vice-versa),
 * `quote_id`/`pricing_rule_id` não-UUID (o quote_id só era julgado
 * depois, na criação), valor com mais de 2 casas (exibição arredondava
 * um preço que não é dinheiro BRL — SSOT fareMoney) e distância/
 * duração acima dos tetos do próprio broker.
 *
 * Expirada pelo relógio local recusa mesmo que o servidor ainda a
 * aceitasse por skew: fail-closed, o usuário recota — nunca cria
 * corrida sobre preço vencido. A autoridade final (single-use,
 * expiração, mode) continua no broker/CAS servidor pós-#660.
 */
function assertValidQuote(
  quote: MobilityPriceQuote,
  requestedMode: MobilityPriceQuoteMode,
): MobilityPriceQuote {
  const amount = parseFareMoney(quote.amount);
  const expiresAtMs =
    typeof quote.expires_at === "string"
      ? Date.parse(quote.expires_at)
      : Number.NaN;

  if (
    !isValidUUID(quote.quote_id) ||
    quote.mode !== requestedMode ||
    quote.currency !== "BRL" ||
    amount === null ||
    amount <= 0 ||
    !Number.isInteger(quote.distance_meters) ||
    quote.distance_meters <= 0 ||
    quote.distance_meters > MOBILITY_QUOTE_MAX_DISTANCE_METERS ||
    !Number.isInteger(quote.duration_seconds) ||
    quote.duration_seconds <= 0 ||
    quote.duration_seconds > MOBILITY_QUOTE_MAX_DURATION_SECONDS ||
    !Number.isFinite(expiresAtMs) ||
    expiresAtMs <= Date.now() ||
    !isValidUUID(quote.pricing_rule_id) ||
    typeof quote.quote_engine_version !== "string" ||
    quote.quote_engine_version.trim() === ""
  ) {
    throw new Error(INVALID_QUOTE_MESSAGE);
  }

  // Forma canônica única pra quem consome: DECIMAL string do broker
  // vira número de centavos exatos, versão sem espaços das bordas.
  return {
    ...quote,
    amount,
    quote_engine_version: quote.quote_engine_version.trim(),
  };
}

export class MobilityPriceQuoteService {
  static async issue(input: MobilityPriceQuoteInput): Promise<MobilityPriceQuote> {
    const params = sanitizeQuoteInput(input);

    const quote = await invokeSupabaseBroker<MobilityPriceQuote, "quote">({
      action: "quote",
      functionName: FUNCTION_NAME,
      noDataMessage: "Mobility pricing broker returned no quote",
      params,
      serviceName: SERVICE_NAME,
    });

    return assertValidQuote(quote, params.mode);
  }
}
