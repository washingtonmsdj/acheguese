import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import {
  RIDE_SEARCH_SNAPSHOT_SELECT,
  type RideSearchSnapshotRow,
} from "./RideSearchSnapshotReadModel";
import { parseFareMoney } from "./fareMoney";
import { parseAvailableSeats } from "@/core/mobility/core/mobilityLoadCapacity";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  neq(column: string, value: unknown): TableClient<TRow>;
  or(filter: string): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  limit(count: number): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
};

type MobilityRideReadDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
  rpc<TRow = Record<string, unknown>>(
    fn: string,
    params?: Record<string, unknown>,
  ): Promise<{ data: TRow | null; error: ErrorLike }>;
};

const mobilityRideReadDb = supabase as unknown as MobilityRideReadDbClient;

export interface MobilityConversationSummary {
  id: string;
  ride_id: string;
  passenger_profile_id: string;
  driver_profile_id: string;
  ride_status: string;
  ride_mode: string;
  origin: string | null;
  destination: string | null;
  final_price: number | null;
  suggested_price: number | null;
  created_at: string;
  updated_at: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface RideBasicInfoRow {
  id: string;
  origin: string | null;
  destination: string | null;
  status: string | null;
  final_price: number | null;
  suggested_price: number | null;
}

type RideAvailableSeatsRow = { available_seats: number | null };
type OperationalVerificationRow = Record<string, unknown>;

export async function getMobilityConversations(): Promise<MobilityConversationSummary[]> {
  try {
    const { data, error } = await mobilityRideReadDb.rpc<MobilityConversationSummary[]>(
      "list_ride_chat_summaries",
    );

    if (error) throw error;
    // Fare cru do RPC não sai da fronteira: inválido vira null.
    return (data ?? []).map((row) => ({
      ...row,
      final_price: parseFareMoney(row.final_price),
      suggested_price: parseFareMoney(row.suggested_price),
    }));
  } catch (error) {
    logger.error("MobilityQueries.getMobilityConversations", { error });
    throw error;
  }
}

export async function getRideWithAddresses(
  rideId: string,
): Promise<RideSearchSnapshotRow | null> {
  try {
    const { data, error } = await mobilityRideReadDb
      .from<RideSearchSnapshotRow>("ride_requests")
      .select(RIDE_SEARCH_SNAPSHOT_SELECT)
      .eq("id", rideId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      suggested_price: parseFareMoney(data.suggested_price),
    };
  } catch (error) {
    logger.error("MobilityQueries.getRideWithAddresses", error as Error);
    throw error;
  }
}

export async function getRideBasicInfo(
  rideId: string,
): Promise<RideBasicInfoRow | null> {
  try {
    const { data, error } = await mobilityRideReadDb
      .from<RideBasicInfoRow>("ride_requests")
      .select("id, origin, destination, status, final_price, suggested_price")
      .eq("id", rideId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      final_price: parseFareMoney(data.final_price),
      suggested_price: parseFareMoney(data.suggested_price),
    };
  } catch (error) {
    logger.error("MobilityQueries.getRideBasicInfo", error as Error);
    throw error;
  }
}

// Capacidade desconhecida (linha ausente ou valor fora do SSOT 1..8)
// e `null` — nunca 0 inventado (onda277); erro de leitura relanca (297B).
export async function getRideAvailableSeats(
  rideId: string,
): Promise<number | null> {
  try {
    const { data, error } = await mobilityRideReadDb
      .from<RideAvailableSeatsRow>("ride_requests")
      .select("available_seats")
      .eq("id", rideId)
      .maybeSingle();

    if (error) throw error;
    return parseAvailableSeats(data?.available_seats);
  } catch (error) {
    logger.error("MobilityQueries.getRideAvailableSeats", error as Error);
    throw error;
  }
}

export async function getOperationalVerificationEntries(
  rideId: string,
  limit = 5,
): Promise<unknown[]> {
  if (limit <= 0) return [];

  const { data, error } = await mobilityRideReadDb.rpc<OperationalVerificationRow>(
    "get_operational_verification_status",
    { p_ride_id: rideId },
  );

  if (error) throw error;
  return data ? [data] : [];
}
