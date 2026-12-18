import {
  invokeSupabaseBroker,
  type SupabaseBrokerClient,
} from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { parseFareMoney, sumFareAmounts } from "./fareMoney";
import { provenTimestamp } from "./provenTimestamp";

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

function mapEarningRow(value: unknown, index: number): DriverEarningReadRow {
  const invalid = (): Error =>
    new Error(
      `${SERVICE_NAME}: linha de ganhos ${index + 1} inválida — leitura recusada em vez de ganho omitido`,
    );
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  const row = value as Record<string, unknown>;
  const createdAt = provenTimestamp(row.created_at);
  const updatedAt = provenTimestamp(row.updated_at);
  if (!createdAt || !updatedAt) throw invalid();
  // completed_at ausente é ausência legítima; presente e inválido é
  // corrupção — cair para updated_at em silêncio mudaria o dia do ganho.
  const completedAt =
    row.completed_at === null || row.completed_at === undefined
      ? null
      : provenTimestamp(row.completed_at);
  if (row.completed_at != null && completedAt === null) throw invalid();

  return {
    created_at: createdAt,
    completed_at: completedAt,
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
   *
   * Erro ≠ vazio: payload sem `earnings` (array) ou qualquer linha sem
   * timestamp provado lança — quem chama mostra erro/retry. Devolver `[]`
   * ou descartar a linha afirmaria "sem ganhos"/total menor sem prova.
   * Dinheiro inválido continua ausência via SSOT `parseFareMoney`
   * (contrato da onda 17), sem apagar a linha nem a tarifa válida.
   */
  static async list(
    _driverProfileId: string,
    options: { sinceIso?: string; limit?: number } = {},
    client?: SupabaseBrokerClient,
  ): Promise<DriverEarningReadRow[]> {
    if (options.sinceIso !== undefined && provenTimestamp(options.sinceIso) === null) {
      throw new Error(`${SERVICE_NAME}: sinceIso inválido — janela de ganhos não provada`);
    }
    if (
      options.limit !== undefined &&
      (!Number.isSafeInteger(options.limit) || options.limit <= 0)
    ) {
      throw new Error(`${SERVICE_NAME}: limit inválido — janela de ganhos não provada`);
    }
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

    if (!Array.isArray(data.earnings)) {
      throw new Error(
        `${SERVICE_NAME}: payload de ganhos sem lista provada — erro, não "sem ganhos"`,
      );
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
