import {
  invokeSupabaseBroker,
  type SupabaseBrokerClient,
} from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { parseFareMoney } from "./fareMoney";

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

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function malformedRow(): never {
  throw new Error("Driver history broker returned a malformed ride row");
}

/**
 * Campo opcional: ausência comprovada (`null`/`undefined`) continua `null`;
 * valor presente inválido é erro, nunca ausência inventada (onda297b) —
 * um `ride_mode` sujo, por exemplo, classificava entrega como viagem.
 */
function optionalString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const parsed = nullableString(value);
  if (!parsed) malformedRow();
  return parsed;
}

function mapHistoryRow(value: unknown): DriverRideHistoryRow {
  // Linha malformada é erro, não descarte silencioso (onda297b): descartar
  // afirmava um histórico menor que o real — inclusive linha sem a
  // redação comprovada (`location_precision`), que não pode ser exibida
  // nem escondida em silêncio. Dinheiro sujo continua ausência via
  // parseFareMoney (contrato onda17).
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    malformedRow();
  }
  const row = value as Record<string, unknown>;

  const id = nullableString(row.id);
  const status = nullableString(row.status);
  const createdAt = nullableString(row.created_at);
  const updatedAt = nullableString(row.updated_at);
  const origin = nullableString(row.origin);
  const destination = nullableString(row.destination);
  const precision = nullableString(row.location_precision);
  const rideMode = optionalString(row.ride_mode);

  if (
    !id ||
    !status ||
    !createdAt ||
    !updatedAt ||
    !origin ||
    !destination ||
    precision !== "region_label"
  ) {
    malformedRow();
  }

  if (
    !Array.isArray(row.feedback_roles) ||
    row.feedback_roles.some(
      (role) => role !== "customer" && role !== "merchant",
    )
  ) {
    malformedRow();
  }
  const feedbackRoles = row.feedback_roles as string[];
  const isDelivery = rideMode === "motoboy";

  return {
    id,
    status,
    ride_mode: rideMode,
    created_at: createdAt,
    updated_at: updatedAt,
    completed_at: optionalString(row.completed_at),
    delivered_at: optionalString(row.delivered_at),
    departure_time: optionalString(row.departure_time),
    final_price: parseFareMoney(row.final_price),
    actual_fare: parseFareMoney(row.actual_fare),
    suggested_price: parseFareMoney(row.suggested_price),
    payment_method: optionalString(row.payment_method),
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
   */
  static async list(
    options: { limit?: number; offset?: number } = {},
    client?: SupabaseBrokerClient,
  ): Promise<DriverRideHistoryRow[]> {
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

    // Payload sem a lista é erro, não "sem histórico" (onda297b): [] só
    // quando o broker comprova a lista vazia. O consumidor
    // (getRidesByDriverProfile → useDriverDashboardBase/React Query) já
    // propaga e tem estado de erro.
    if (!Array.isArray(data.rides)) {
      throw new Error("Driver history broker returned no rides list");
    }
    return data.rides.map(mapHistoryRow);
  }
}
