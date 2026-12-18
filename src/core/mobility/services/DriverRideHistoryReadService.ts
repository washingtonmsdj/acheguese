import {
  invokeSupabaseBroker,
  type SupabaseBrokerClient,
} from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { parseFareMoney } from "./fareMoney";
import { provenTimestamp } from "./provenTimestamp";

export interface DriverRideHistoryRow {
  id: string;
  status: string;
  ride_mode: string | null;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  delivered_at?: string | null;
  departure_time?: string | null;
  final_price?: number | null;
  actual_fare?: number | null;
  suggested_price?: number | null;
  payment_method?: string | null;
  origin: string;
  destination: string;
  location_precision: "region_label";
  feedback_roles: string[];
  type: "viagem" | "entrega";
  passenger: { name: "Passageiro" | "Cliente" };
}

type HistoryPayload = { rides?: unknown };
type DriverHistoryAction = "getDriverRideHistory";

const FUNCTION_NAME = "mobility-rpc";
const SERVICE_NAME = "DriverRideHistoryReadService";

/** String provada: texto com conteúdo, devolvida sem espaços das bordas. */
function provenString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Campo opcional: ausente (`null`/`undefined`) é ausência legítima;
 * presente sem prova é corrupção de leitura, nunca ausência inventada.
 */
function optionalProven<T>(
  value: unknown,
  prove: (value: unknown) => T | null,
): T | null | undefined {
  if (value === null || value === undefined) return null;
  return prove(value) ?? undefined;
}

function mapHistoryRow(value: unknown, index: number): DriverRideHistoryRow {
  const invalid = (): Error =>
    new Error(
      `Driver history broker returned a malformed ride row (index ${index})`,
    );
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  const row = value as Record<string, unknown>;

  const id = provenString(row.id);
  const status = provenString(row.status);
  const createdAt = provenTimestamp(row.created_at);
  const updatedAt = provenTimestamp(row.updated_at);
  const origin = provenString(row.origin);
  const destination = provenString(row.destination);
  const rideMode = optionalProven(row.ride_mode, provenString);
  const completedAt = optionalProven(row.completed_at, provenTimestamp);
  const deliveredAt = optionalProven(row.delivered_at, provenTimestamp);
  const departureTime = optionalProven(row.departure_time, provenTimestamp);
  const paymentMethod = optionalProven(row.payment_method, provenString);

  if (
    !id ||
    !status ||
    !createdAt ||
    !updatedAt ||
    !origin ||
    !destination ||
    row.location_precision !== "region_label" ||
    rideMode === undefined ||
    completedAt === undefined ||
    deliveredAt === undefined ||
    departureTime === undefined ||
    paymentMethod === undefined
  ) {
    throw invalid();
  }

  // Papel de feedback fora do contrato não some em silêncio: filtrar
  // esconderia uma ação de avaliação que o motorista deveria ver.
  if (
    !Array.isArray(row.feedback_roles) ||
    row.feedback_roles.some((role) => role !== "customer" && role !== "merchant")
  ) {
    throw invalid();
  }
  const feedbackRoles = row.feedback_roles as string[];
  const isDelivery = rideMode === "motoboy";

  return {
    id,
    status,
    ride_mode: rideMode,
    created_at: createdAt,
    updated_at: updatedAt,
    completed_at: completedAt,
    delivered_at: deliveredAt,
    departure_time: departureTime,
    final_price: parseFareMoney(row.final_price),
    actual_fare: parseFareMoney(row.actual_fare),
    suggested_price: parseFareMoney(row.suggested_price),
    payment_method: paymentMethod,
    origin,
    destination,
    location_precision: "region_label",
    feedback_roles: feedbackRoles,
    type: isDelivery ? "entrega" : "viagem",
    passenger: { name: isDelivery ? "Cliente" : "Passageiro" },
  };
}

export class DriverRideHistoryReadService {
  /**
   * History authority is the authenticated user derived by mobility-rpc.
   * The browser provides only pagination controls.
   *
   * Erro ≠ vazio: payload sem `rides` (array), linha sem prova ou id
   * duplicado lança — quem chama mostra erro/retry. Devolver `[]` ou
   * descartar a linha afirmaria "sem corridas"/histórico menor sem prova.
   * Dinheiro inválido continua ausência via SSOT `parseFareMoney`
   * (contrato da onda 17), sem apagar a linha nem a tarifa válida.
   */
  static async list(
    options: { limit?: number; offset?: number } = {},
    client?: SupabaseBrokerClient,
  ): Promise<DriverRideHistoryRow[]> {
    if (
      (options.limit !== undefined &&
        (!Number.isSafeInteger(options.limit) || options.limit <= 0)) ||
      (options.offset !== undefined &&
        (!Number.isSafeInteger(options.offset) || options.offset < 0))
    ) {
      throw new Error(
        `${SERVICE_NAME}: paginação do histórico não provada — leitura recusada`,
      );
    }
    const data = await invokeSupabaseBroker<HistoryPayload, DriverHistoryAction>({
      action: "getDriverRideHistory",
      client,
      functionName: FUNCTION_NAME,
      noDataMessage: "Driver history broker returned no data",
      params: {
        limit: options.limit ?? 200,
        offset: options.offset ?? 0,
      },
      serviceName: SERVICE_NAME,
    });

    if (!data || !Array.isArray(data.rides)) {
      throw new Error(
        "Driver history broker returned no rides list",
      );
    }
    const rows = data.rides.map(mapHistoryRow);
    const seenIds = new Set<string>();
    for (const row of rows) {
      if (seenIds.has(row.id)) {
        throw new Error(
          `${SERVICE_NAME}: id de corrida duplicado no histórico — leitura recusada`,
        );
      }
      seenIds.add(row.id);
    }
    return rows;
  }
}
