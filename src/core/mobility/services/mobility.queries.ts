/**
 * MOBILITY QUERIES - leitura de dados.
 *
 * Responsabilidade unica: consultas do dominio de mobilidade.
 * Escritas e transicoes permanecem nos comandos/RPCs canonicos.
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { sanitizeForILike } from "@/shared/utils/sqlSanitization";
import { profileService } from "@/core/profiles/services/ProfileService";
import type { RideRequest } from "@/core/mobility/types/types";
import {
  DRIVER_OWNED_OPEN_RIDE_STATUSES,
  QUERYABLE_CLOSED_RIDE_STATUSES,
  QUERYABLE_OPEN_RIDE_STATUSES,
} from "@/core/mobility/core/RideLifecycleStatus";
import { RIDE_MODE, type SourceType } from "../constants";
import { MobilityDispatchConfigService } from "./MobilityDispatchConfigService";
import { DriverRideHistoryReadService } from "./DriverRideHistoryReadService";
import {
  RIDE_REQUEST_READ_SELECT,
  toRideRequestReadModel,
  type RideRequestReadRow,
} from "./RideRequestReadModel";
import { toRideDeliveryGuardContext } from "./RideRequestContractMapper";

export {
  getMobilityConversations,
  getOperationalVerificationEntries,
  getRideAvailableSeats,
  getRideBasicInfo,
  getRideWithAddresses,
} from "./mobility.ride-read-queries";
export {
  getCompletedRidePaymentsByDriver,
  getDriverCompleteProfile,
  getDriverEarnings,
  getDriverOfferCapabilities,
  getDriverProfiles,
  getMobilityStats,
  getPassengerRating,
  getTopDrivers,
  type DriverOfferCapabilitiesRow,
} from "./MobilityServiceDriverQueries";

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
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  is(column: string, value: null): TableClient<TRow>;
  not(column: string, operator: string, value: unknown): TableClient<TRow>;
  or(filter: string): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  lte(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  limit(count: number): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
};

type MobilityQueriesDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const supabaseClient = supabase as unknown as MobilityQueriesDbClient;

export interface RideDispatchContextRow {
  ride_mode: string | null;
  source_type: string | null;
  is_scheduled: boolean;
  scheduled_for: string | null;
  status: string | null;
}

interface RideDispatchContextDbRow {
  ride_mode: string | null;
  source_type: string | null;
  departure_time: string | null;
  status: string | null;
}

export interface MotoboyRuntimeDatabaseChecks {
  rideRequestsColumnsOk: boolean;
  driverDataColumnsOk: boolean;
  driverAvailabilityColumnsOk: boolean;
  motoboyPricingActive: boolean;
  motoboyEnabledDrivers: number;
  details: string[];
}

function rideSortTimestamp(ride: unknown): number {
  if (!ride || typeof ride !== "object" || Array.isArray(ride)) return 0;
  const row = ride as Record<string, unknown>;
  for (const field of ["completed_at", "delivered_at", "updated_at", "created_at"]) {
    const value = row[field];
    if (typeof value !== "string") continue;
    const timestamp = new Date(value).getTime();
    if (!Number.isNaN(timestamp)) return timestamp;
  }
  return 0;
}

/** Buscar corrida por ID no contrato bounded de runtime/UI. */
export async function getRideById(id: string): Promise<RideRequest | null> {
  try {
    const { data, error } = await supabaseClient
      .from<RideRequestReadRow>("ride_requests")
      .select(RIDE_REQUEST_READ_SELECT)
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return data ? toRideRequestReadModel(data) : null;
  } catch (error) {
    logger.error("MobilityQueries.getRideById", error as Error);
    return null;
  }
}

export type RideDeliveryGuardContext = Pick<
  RideRequest,
  "ride_mode" | "source_type" | "source_id"
>;

interface RideDeliveryGuardDbRow {
  ride_mode: string | null;
  source_type: string | null;
  source_id: string | null;
}

/**
 * Contexto minimo do portao das acoes de entrega (onda entregas-13):
 * modo/origem da corrida, e so.
 *
 * O guardDeliveryAction (onda 6) chamava getRideById — o read model
 * completo de 28 colunas (enderecos, coordenadas, precos, carimbos)
 * — apenas para o puro resolveDeliveryActionBlock comparar
 * ride_mode, source_type e source_id antes de cada uma das 5
 * mutacoes. Nenhuma leitura estreita existente servia:
 * getRideBasicInfo nao traz modo/origem, e getRideDispatchContextById
 * nao traz source_id (e lanca no erro, enquanto o portao precisa de
 * null = "nao consegui conferir, bloqueia"). Aqui: 3 colunas, os
 * normalizadores fail-closed do contrato (toRideDeliveryGuardContext)
 * e erro vira log + null — a mesma semantica do getRideById. Quem
 * precisa do modelo completo (realtime do useDelivery, telas) segue
 * no getRideById.
 */
export async function getRideDeliveryGuardContext(
  rideId: string,
): Promise<RideDeliveryGuardContext | null> {
  try {
    const { data, error } = await supabaseClient
      .from<RideDeliveryGuardDbRow>("ride_requests")
      .select("ride_mode, source_type, source_id")
      .eq("id", rideId)
      .maybeSingle();

    if (error) throw error;
    return data ? toRideDeliveryGuardContext(data) : null;
  } catch (error) {
    logger.error("MobilityQueries.getRideDeliveryGuardContext", error as Error);
    return null;
  }
}

const RIDE_LIST_PAGE_SIZE = 500;

/**
 * Le uma lista de corridas ate esgotar (onda303b): consulta unica e
 * cortada pelo PostgREST em 1000 linhas e o parcial era afirmado
 * como total. Erro em qualquer pagina propaga (nunca parcial como
 * total); payload nulo sem erro lanca (erro nao e vazio). O chamador
 * declara filtros e a ordem total estavel (created_at + id).
 */
async function fetchAllRideRequestRows(
  buildQuery: () => TableClient<RideRequestReadRow>,
): Promise<RideRequestReadRow[]> {
  const rows: RideRequestReadRow[] = [];
  for (let from = 0; ; from += RIDE_LIST_PAGE_SIZE) {
    const { data, error } = await buildQuery().range(
      from,
      from + RIDE_LIST_PAGE_SIZE - 1,
    );
    if (error) throw error;
    if (!Array.isArray(data)) {
      throw new Error("MobilityQueries: payload nulo sem erro");
    }
    rows.push(...data);
    if (data.length < RIDE_LIST_PAGE_SIZE) break;
  }
  return rows;
}

/** Buscar corridas por passageiro. O passageiro e dono da solicitacao. */
export async function getRidesByPassenger(
  passengerProfileId: string,
): Promise<RideRequest[]> {
  const rows = await fetchAllRideRequestRows(() =>
    supabaseClient
      .from<RideRequestReadRow>("ride_requests")
      .select(RIDE_REQUEST_READ_SELECT)
      .eq("passenger_profile_id", passengerProfileId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  );
  return rows.map(toRideRequestReadModel);
}

/**
 * Buscar corridas do motorista sem manter PII terminal no browser.
 *
 * - ride_requests: apenas estados em que o motorista ja e participante ativo;
 * - get_driver_ride_history: historico terminal redigido e escopado ao owner.
 *
 * Oferta pre-aceite pertence exclusivamente ao MobilityOfferService.
 */
export async function getRidesByDriverProfile(driverProfileId: string): Promise<unknown[]> {
  const [activeRows, history] = await Promise.all([
    fetchAllRideRequestRows(() =>
      supabaseClient
        .from<RideRequestReadRow>("ride_requests")
        .select(RIDE_REQUEST_READ_SELECT)
        .eq("driver_profile_id", driverProfileId)
        .in("status", DRIVER_OWNED_OPEN_RIDE_STATUSES)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false }),
    ),
    DriverRideHistoryReadService.list(),
  ]);

  const activeRides = activeRows.map(toRideRequestReadModel);
  return [...activeRides, ...history].sort(
    (left, right) => rideSortTimestamp(right) - rideSortTimestamp(left),
  );
}

/** Buscar corrida ativa por perfil de motorista. */
export async function getActiveRideByDriverProfile(
  driverProfileId: string,
  statuses: string[],
  excludeRideId?: string,
): Promise<unknown | null> {
  let query = supabaseClient
    .from("ride_requests")
    .select("id")
    .eq("driver_profile_id", driverProfileId)
    .in("status", statuses);

  if (excludeRideId) {
    query = query.neq("id", excludeRideId);
  }

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data || null;
}

/** Buscar a corrida aberta mais recente do usuario (passageiro ou motorista). */
export async function getActiveRide(userProfileId: string): Promise<RideRequest | null> {
  const { data, error } = await supabaseClient
    .from<RideRequestReadRow>("ride_requests")
    .select(RIDE_REQUEST_READ_SELECT)
    .or(`passenger_profile_id.eq.${sanitizeForILike(userProfileId)},driver_profile_id.eq.${sanitizeForILike(userProfileId)}`)
    .in("status", QUERYABLE_OPEN_RIDE_STATUSES)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    // Erro nao e ausencia (onda303b): devolver null afirmava "sem
    // corrida ativa" a partir de falha de leitura. null so com
    // ausencia comprovada; o consumidor (React Query) tem erro.
    logger.error("MobilityQueries.getActiveRide", error as Error, { userProfileId });
    throw error;
  }
  return data ? toRideRequestReadModel(data) : null;
}

/** Buscar dados de dispatch da corrida. */
export async function getRideDispatchData(rideId: string): Promise<unknown | null> {
  const { data, error } = await supabaseClient
    .from("ride_requests")
    .select(`
      id,
      status,
      passenger_profile_id,
      pickup_address_id,
      pickup_location_id,
      ride_mode,
      created_at,
      pickup_address:addresses!pickup_address_id(latitude, longitude)
    `)
    .eq("id", rideId)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

export async function getRideDispatchContextById(
  rideId: string,
): Promise<RideDispatchContextRow | null> {
  const { data, error } = await supabaseClient
    .from<RideDispatchContextDbRow>("ride_requests")
    .select("ride_mode, source_type, departure_time, status")
    .eq("id", rideId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const scheduledFor = data.departure_time;
  const minAdvanceHours =
    MobilityDispatchConfigService.getGlobalConfig().reservationBoard.minAdvanceHours;
  const isScheduled =
    Boolean(scheduledFor) &&
    new Date(scheduledFor as string).getTime() >=
      Date.now() + minAdvanceHours * 60 * 60 * 1000;

  return {
    ride_mode: data.ride_mode,
    source_type: data.source_type,
    is_scheduled: isScheduled,
    scheduled_for: isScheduled ? scheduledFor : null,
    status: data.status,
  };
}

/**
 * Paginacao exaustiva SSOT das listas de corridas do usuario
 * (onda302b): sem `range`, o PostgREST trunca em 1000 linhas e a
 * lista parcial era afirmada como total (historico/stats errados).
 * Ordem total estavel (created_at + id) para paginas nao se
 * sobreporem; erro em qualquer pagina propaga (nunca parcial como
 * total) e payload nulo sem erro lanca (erro != vazio).
 */
const USER_RIDE_PAGE_SIZE = 500;

async function fetchAllUserRideRows(
  query: TableClient<RideRequestReadRow>,
): Promise<RideRequestReadRow[]> {
  const rows: RideRequestReadRow[] = [];
  for (let from = 0; ; from += USER_RIDE_PAGE_SIZE) {
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + USER_RIDE_PAGE_SIZE - 1);
    if (error) throw error;
    if (!data) {
      throw new Error("MobilityQueries: payload nulo em lista de corridas");
    }
    rows.push(...data);
    if (data.length < USER_RIDE_PAGE_SIZE) return rows;
  }
}

/**
 * Buscar entregas do usuario ja recortadas por origem no servidor
 * (onda entregas-12, projecao minima da lista de entregas).
 *
 * O useDelivery/useMotoboy so trabalha com entregas (ride_mode =
 * motoboy) de UMA origem declarada. Antes esta consulta era o
 * getUserRides: o navegador recebia TODAS as corridas do usuario
 * (passageiro e entregas de qualquer origem, com o read model
 * completo) so para o hook filtrar no cliente. O recorte por modo e
 * origem agora acontece na consulta; o filtro fail-closed do hook
 * (isDeliveryRideOfSource) segue como defesa sobre o que volta.
 */
export async function getUserDeliveries(
  userId: string,
  sourceType: SourceType,
  sourceId?: string,
): Promise<RideRequest[]> {
  try {
    const activeProfile = await profileService.getActiveProfile(userId);
    if (!activeProfile?.id) return [];

    let query = supabaseClient
      .from<RideRequestReadRow>("ride_requests")
      .select(RIDE_REQUEST_READ_SELECT)
      .or(
        `passenger_profile_id.eq.${sanitizeForILike(activeProfile.id)},driver_profile_id.eq.${sanitizeForILike(activeProfile.id)}`,
      )
      .eq("ride_mode", RIDE_MODE.MOTOBOY)
      .eq("source_type", sourceType);

    if (sourceId) {
      query = query.eq("source_id", sourceId);
    }

    return (await fetchAllUserRideRows(query)).map(toRideRequestReadModel);
  } catch (error) {
    logger.error("MobilityQueries.getUserDeliveries", error as Error);
    throw error;
  }
}

/** Buscar corridas do usuario (passageiro ou motorista) pelo perfil ativo. */
export async function getUserRides(userId: string): Promise<RideRequest[]> {
  try {
    const activeProfile = await profileService.getActiveProfile(userId);
    if (!activeProfile?.id) return [];

    const query = supabaseClient
      .from<RideRequestReadRow>("ride_requests")
      .select(RIDE_REQUEST_READ_SELECT)
      .or(`passenger_profile_id.eq.${sanitizeForILike(activeProfile.id)},driver_profile_id.eq.${sanitizeForILike(activeProfile.id)}`)
      .order("created_at", { ascending: false });

    return (await fetchAllUserRideRows(query)).map(toRideRequestReadModel);
  } catch (error) {
    logger.error("MobilityQueries.getUserRides", error as Error);
    throw error;
  }
}

/**
 * Buscar o historico do usuario ja recortado no servidor
 * (onda entregas-17, mesma otica da onda 12).
 *
 * Os dois consumidores de historico (useRideHistory e
 * RideHistoryUnified) chamavam getUserRides e descartavam no cliente
 * 100% das corridas abertas com isClosedRideStatus. O recorte agora
 * acontece na consulta, com a lista SSOT de status encerrados
 * consultaveis (canonicos terminais + o legado `cancelled`) — a mesma
 * lista que o isClosedRideStatus confere depois da normalizacao,
 * entao o conjunto que volta e exatamente o que o filtro do cliente
 * aprovaria. A projecao segue o read model completo: cartoes,
 * filtros (preco/data/modo) e estatisticas do historico leem
 * enderecos, precos, datas e cancelamento. O filtro fail-closed dos
 * hooks segue como defesa sobre o que volta. Quem precisa de abertas
 * + encerradas na mesma lista (useMobilidade/paginas) segue no
 * getUserRides.
 */
export async function getUserRideHistory(userId: string): Promise<RideRequest[]> {
  // Erro de leitura nao e historico vazio: falha ao resolver o perfil, erro
  // da consulta ou payload nulo sem erro propagam para o consumidor exibir
  // estado de erro. [] so com ausencia comprovada (sem perfil ativo ou
  // consulta concluida sem linhas).
  const activeProfile = await profileService.getActiveProfile(userId);
  if (!activeProfile?.id) return [];

  try {
    const query = supabaseClient
      .from<RideRequestReadRow>("ride_requests")
      .select(RIDE_REQUEST_READ_SELECT)
      .or(`passenger_profile_id.eq.${sanitizeForILike(activeProfile.id)},driver_profile_id.eq.${sanitizeForILike(activeProfile.id)}`)
      .in("status", QUERYABLE_CLOSED_RIDE_STATUSES)
      .order("created_at", { ascending: false });

    return (await fetchAllUserRideRows(query)).map(toRideRequestReadModel);
  } catch (error) {
    logger.error("MobilityQueries.getUserRideHistory", error as Error);
    throw error;
  }
}

/** Buscar dados do motorista por ID de perfil. */
export async function getDriverDataIdByProfileId(
  profileId: string,
): Promise<string | null> {
  try {
    const { data, error } = await supabaseClient
      .from<{ id: string }>("driver_data")
      .select("id")
      .eq("profile_id", profileId)
      .maybeSingle();

    if (error) {
      logger.error("MobilityQueries.getDriverDataIdByProfileId", error);
      return null;
    }

    return data?.id ?? null;
  } catch (error) {
    logger.error(
      "MobilityQueries.getDriverDataIdByProfileId - unexpected error",
      error,
    );
    return null;
  }
}

/**
 * Runtime summary consumed by DriverService.impl.
 * Presence, availability and GPS belong exclusively to driver_availability.
 */
export async function getDriverData(profileId: string): Promise<unknown | null> {
  try {
    const { data, error } = await supabaseClient
      .from("driver_data")
      .select("profile_id, rating, total_rides, is_verified, created_at, updated_at")
      .eq("profile_id", profileId)
      .maybeSingle();

    if (error) {
      logger.error("MobilityQueries.getDriverData", error);
      return null;
    }

    return data;
  } catch (error) {
    logger.error("MobilityQueries.getDriverData - unexpected error", error);
    return null;
  }
}

/**
 * Estatisticas do motorista sem carregar o agregado inteiro de driver_data.
 * Campos de presenca/localizacao nao pertencem a este read model.
 */
export async function getDriverStatsDetailed(driverProfileId: string): Promise<unknown | null> {
  try {
    const { data, error } = await supabaseClient
      .from("driver_data")
      // driver_data nao tem is_suspended: suspensao e do perfil (profiles),
      // lida via isProfileSuspended no MobilityServiceDriverQueries.
      .select(
        "profile_id, rating, total_rides, total_rides_completed, total_rides_cancelled, acceptance_rate, cancellation_rate, is_verified, subscription_active, can_do_delivery, can_do_rides, created_at, updated_at",
      )
      .eq("profile_id", driverProfileId)
      .maybeSingle();

    if (error) {
      logger.error("MobilityQueries.getDriverStatsDetailed", error);
      return null;
    }

    return data;
  } catch (error) {
    logger.error("MobilityQueries.getDriverStatsDetailed - unexpected error", error);
    return null;
  }
}

export async function getMotoboyRuntimeDatabaseChecks(): Promise<MotoboyRuntimeDatabaseChecks> {
  const details: string[] = [];

  // This is a capability/schema probe only. HEAD validates the selected columns
  // without materializing recipient contact, delivery notes or proof payloads.
  const rideColumnsResult = await supabaseClient
    .from("ride_requests")
    .select(
      [
        "id",
        "ride_mode",
        "source_type",
        "source_id",
        "recipient_name",
        "recipient_phone",
        "delivery_notes",
        "package_description",
        "package_size",
        "proof_of_delivery",
        "pickup_confirmed_at",
        "delivered_at",
        "failed_delivery_at",
        "failed_delivery_reason",
      ].join(", "),
      { head: true },
    )
    .limit(1);

  const driverDataColumnsResult = await supabaseClient
    .from("driver_data")
    .select("profile_id, can_do_delivery, can_do_rides")
    .limit(1);

  const driverAvailabilityColumnsResult = await supabaseClient
    .from("driver_availability")
    .select("profile_id, active_ride_id, active_ride_mode, busy_since, last_seen_at")
    .limit(1);

  const pricingResult = await supabaseClient
    .from("pricing_rules")
    .select("id")
    .eq("mode", "motoboy")
    .eq("is_active", true)
    .limit(1);

  const motoboyDriversResult = await supabaseClient
    .from("driver_data")
    .select("profile_id", { count: "exact", head: true })
    .eq("can_do_delivery", true);

  if (rideColumnsResult.error) {
    details.push(`ride_requests columns error: ${rideColumnsResult.error.message}`);
  }
  if (driverDataColumnsResult.error) {
    details.push(`driver_data columns error: ${driverDataColumnsResult.error.message}`);
  }
  if (driverAvailabilityColumnsResult.error) {
    details.push(`driver_availability columns error: ${driverAvailabilityColumnsResult.error.message}`);
  }
  if (pricingResult.error) {
    details.push(`pricing query error: ${pricingResult.error.message}`);
  }
  if (motoboyDriversResult.error) {
    details.push(`motoboy drivers query error: ${motoboyDriversResult.error.message}`);
  }

  return {
    rideRequestsColumnsOk: !rideColumnsResult.error,
    driverDataColumnsOk: !driverDataColumnsResult.error,
    driverAvailabilityColumnsOk: !driverAvailabilityColumnsResult.error,
    motoboyPricingActive: ((pricingResult.data as { id: string }[] | null) ?? []).length > 0,
    motoboyEnabledDrivers: (motoboyDriversResult as { count?: number | null }).count ?? 0,
    details,
  };
}
