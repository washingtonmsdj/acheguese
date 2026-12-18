import {
  invokeSupabaseBroker,
  type SupabaseBrokerClient,
} from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { parseFareMoney, sumFareAmounts } from "./fareMoney";

export interface DriverEarningReadRow {
  created_at: string;
  completed_at: string | null;
  updated_at: string;
  final_price: number | null;
  actual_fare: number | null;
}

type EarningsPayload = { earnings?: unknown };
type DriverEarningsAction = "getDriverEarningsHistory";

const FUNCTION_NAME = "mobility-rpc";
const SERVICE_NAME = "DriverEarningsReadService";

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function mapEarningRow(value: unknown): DriverEarningReadRow {
  // Linha malformada é erro, não descarte silencioso (onda296b): descartar
  // subnotificava o total e afirmava um ganho menor que o real. Dinheiro
  // sujo continua ausência via parseFareMoney (contrato onda17).
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Driver earnings broker returned a malformed earning row");
  }
  const row = value as Record<string, unknown>;
  const createdAt = nullableString(row.created_at);
  const updatedAt = nullableString(row.updated_at);
  if (!createdAt || !updatedAt) {
    throw new Error("Driver earnings broker returned a malformed earning row");
  }
  if (
    row.completed_at !== null &&
    row.completed_at !== undefined &&
    !nullableString(row.completed_at)
  ) {
    throw new Error("Driver earnings broker returned a malformed earning row");
  }

  return {
    created_at: createdAt,
    completed_at: nullableString(row.completed_at),
    updated_at: updatedAt,
    final_price: parseFareMoney(row.final_price),
    actual_fare: parseFareMoney(row.actual_fare),
  };
}

export class DriverEarningsReadService {
  /**
   * `driverProfileId` is intentionally not sent to the server. It remains in
   * the client API only as a local query/cache selector while migration callers
   * converge. mobility-rpc derives the driver from the authenticated user.
   */
  static async list(
    _driverProfileId: string,
    options: { sinceIso?: string; limit?: number } = {},
    client?: SupabaseBrokerClient,
  ): Promise<DriverEarningReadRow[]> {
    const data = await invokeSupabaseBroker<EarningsPayload, DriverEarningsAction>({
      action: "getDriverEarningsHistory",
      client,
      functionName: FUNCTION_NAME,
      noDataMessage: "Driver earnings broker returned no data",
      params: {
        since: options.sinceIso ?? null,
        limit: options.limit ?? 500,
      },
      serviceName: SERVICE_NAME,
    });

    // Payload sem a lista é erro, não "sem ganhos" (onda296b): [] só quando
    // o broker comprova a lista vazia. Consumidores já têm estado de erro
    // (WeeklyEarningsChart) ou propagam (getCompletedRidePaymentsByDriver).
    if (!Array.isArray(data.earnings)) {
      throw new Error("Driver earnings broker returned no earnings list");
    }
    return data.earnings.map(mapEarningRow);
  }

  static async total(
    driverProfileId: string,
    options: { sinceIso?: string; limit?: number } = {},
    client?: SupabaseBrokerClient,
  ): Promise<number> {
    const rows = await this.list(driverProfileId, options, client);
    return sumFareAmounts(rows);
  }
}
