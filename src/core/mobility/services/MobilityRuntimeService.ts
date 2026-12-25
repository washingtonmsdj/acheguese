/**
 * Mobility runtime service (singleton).
 *
 * Centralizes write/runtime operations and keeps static/admin reads isolated.
 */

import { supabase } from "@/integrations/supabase";
import type { Tables, TablesUpdate } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import { logger } from "@/shared/utils/logger";
import { sanitizeDriverSelfServiceUpdate } from "./driverDataSelfService";
import { DriverEarningsReadService } from "./DriverEarningsReadService";
import { MobilityRpcService } from "./MobilityRpcService";
import { resolveDriverDataRecord } from "./driverDataRecord";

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
  insert(values: Record<string, unknown> | Record<string, unknown>[]): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  is(column: string, value: null): TableClient<TRow>;
  or(filter: string): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  limit(count: number): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
  single(): Promise<SingleQueryPayload<TRow>>;
};

type MobilityRuntimeDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
  rpc<T>(fn: string, params?: Record<string, unknown>): Promise<{
    data: T | null;
    error: ErrorLike;
  }>;
};

const db = supabase as unknown as MobilityRuntimeDbClient;

type DriverDataRecord = Tables<"driver_data">;
type DriverVerificationStatusRow = {
  is_verified: boolean | null;
  subscription_active: boolean | null;
};
type DriverAvailabilityPresenceRow = {
  is_online: boolean | null;
  is_available: boolean | null;
  last_location_update: string | null;
};
type DriverStatsDetailedRow = Pick<
  DriverDataRecord,
  | "rating"
  | "total_rides"
  | "total_rides_completed"
  | "total_rides_cancelled"
  | "acceptance_rate"
  | "cancellation_rate"
  | "is_verified"
  | "subscription_active"
> & {
  is_online: boolean;
  is_available: boolean;
  last_location_update: string | null;
};

const DRIVER_RUNTIME_IDENTITY_SELECT = [
  "profile_id",
  "is_verified",
  "subscription_active",
  "rating",
  "total_rides",
  "total_rides_completed",
  "total_rides_cancelled",
  "acceptance_rate",
  "cancellation_rate",
  "license_number",
  "license_category",
  "license_expiry",
  "license_state",
  "vehicle_type",
  "vehicle_plate",
  "vehicle_model",
  "vehicle_year",
  "vehicle_color",
  "documents_verified",
  "documents_verified_at",
  "background_check_status",
  "background_check_date",
  "can_do_delivery",
  "can_do_rides",
  "created_at",
  "updated_at",
].join(", ");

class MobilityServiceInstance {
  private async resolveDriverProfileId(identifier: string): Promise<string | null> {
    // Erro != ausencia (onda291b): profileService devolve null para
    // ausencia provada e lanca em falha de leitura. Engolir a falha aqui
    // convertia erro de rede/RLS em "sem perfil de motorista" — e o
    // useDriverProfileIdentity, ao ver null com bootstrap admin liberado,
    // criava perfil operacional a partir de uma leitura que nunca provou
    // ausencia. A falha propaga; null so nasce de ausencia provada.
    const profile = await profileService.getProfileById(identifier);
    if (profile?.profile_type === "driver") {
      return profile.id;
    }

    const driverProfile = await profileService.getProfileByType(identifier, "driver");
    return driverProfile?.id ?? null;
  }

  private async getDriverAvailabilityPresence(
    driverProfileId: string,
  ): Promise<DriverAvailabilityPresenceRow | null> {
    const { data, error } = await db
      .from<DriverAvailabilityPresenceRow>("driver_availability")
      .select("is_online, is_available, last_location_update")
      .eq("profile_id", driverProfileId)
      .maybeSingle();

    if (error) throw error;
    return data;
  }

  // -- Driver --------------------------------------------------------------

  async getDriverData(identifier: string): Promise<DriverDataRecord | null> {
    // Erro propaga (onda291b): null e ausencia provada (sem perfil, sem
    // linha ou linha fora do contrato), nunca falha de leitura disfarcada.
    const driverProfileId = await this.resolveDriverProfileId(identifier);
    if (!driverProfileId) return null;

    const { data, error } = await db
      .from<DriverDataRecord>("driver_data")
      .select(DRIVER_RUNTIME_IDENTITY_SELECT)
      .eq("profile_id", driverProfileId)
      .maybeSingle();

    if (error) throw error;
    // The row was typed only by the generic declared at this call
    // site — a declared type is not a proof. It resolves through the
    // same fail-closed barrier as the admin bootstrap (onda39,
    // driverDataRecord.ts) before becoming driver identity: a field
    // outside the stored contract of driver_data becomes absence,
    // never a coerced value — a string "false" in can_do_delivery is
    // truthy and decided the delivery authorization in
    // MotoboyAuthorizationService. The cast only reaffirms this
    // service's declared row type over the barrier's proven record
    // (the identity select is a partial projection by design; the
    // presence fields it does not fetch resolve as absence and the
    // caller overwrites them canonically).
    return resolveDriverDataRecord(data) as DriverDataRecord | null;
  }

  async updateDriverData(
    identifier: string,
    updates: TablesUpdate<"driver_data">,
  ): Promise<DriverDataRecord | null> {
    try {
      const driverProfileId = await this.resolveDriverProfileId(identifier);
      if (!driverProfileId) {
        throw new Error("Driver profile not found");
      }

      const safeUpdates = sanitizeDriverSelfServiceUpdate(
        updates as Record<string, unknown>,
      );
      if (Object.keys(safeUpdates).length === 0) {
        return this.getDriverData(driverProfileId);
      }

      const { data, error } = await db.rpc<DriverDataRecord>(
        "update_owned_driver_data",
        {
          p_profile_id: driverProfileId,
          p_updates: safeUpdates,
        },
      );

      if (error) throw error;
      // The RPC response was typed only by the generic declared at
      // this call site — a declared type is not a proof. It resolves
      // through the same fail-closed barrier as the admin bootstrap
      // (onda39) and the common read (onda40) before becoming driver
      // identity: a field outside the stored contract of driver_data
      // becomes absence, never a coerced value — a string "false" in
      // can_do_delivery is truthy and would decide the delivery
      // authorization on an unproven field. The cast only reaffirms
      // this service's declared row type over the barrier's proven
      // record.
      return resolveDriverDataRecord(data) as DriverDataRecord | null;
    } catch (error) {
      logger.error("mobilityService.updateDriverData", error as Error, {
        identifier,
        updates,
      });
      throw error;
    }
  }

  // Ride lifecycle mutations are owned by RideOperationalService/mobility-rpc.

  async checkSuspensionExpiry(profileId: string): Promise<void> {
    // Erro propaga (onda291b): o chamador (DriverSuspensionAlert) ja tem
    // catch proprio que registra a falha; engolir aqui afirmava
    // "reconciliado" sem ter lido nem levantado a suspensao.
    const profile = await profileService.getProfileById(profileId);

    if (!profile?.is_suspended || !profile?.suspended_until) return;

    const suspendedUntil = new Date(profile.suspended_until);
    if (suspendedUntil < new Date()) {
      await profileService.clearExpiredSuspension(profileId);

      logger.info("mobilityService.checkSuspensionExpiry - suspension lifted", { profileId });
    }
  }

  async updateDriverOnlineStatus(driverProfileId: string, isOnline: boolean): Promise<void> {
    const result = await MobilityRpcService.updateDriverAvailability({
      driverProfileId,
      availabilityAction: isOnline ? "go_online" : "go_offline",
    });

    if (result.success !== true) {
      throw new Error(
        result.error ||
          result.reason ||
          (isOnline ? "Could not set driver online" : "Could not set driver offline"),
      );
    }
  }

  async getDriverStatsDetailed(driverProfileId: string): Promise<DriverStatsDetailedRow | null> {
    // Erro propaga (onda291b): null e ausencia provada da linha; falha de
    // leitura nao vira "estatisticas nao disponiveis" nem esconde a
    // suspensao no DriverSuspensionAlert (que trata a falha das metricas
    // sem derrubar o status de suspensao ja provado).
    const [driverResult, availability] = await Promise.all([
      db
        .from<Omit<DriverStatsDetailedRow, "is_online" | "is_available" | "last_location_update">>("driver_data")
        .select(
          "rating, total_rides, total_rides_completed, total_rides_cancelled, acceptance_rate, cancellation_rate, is_verified, subscription_active",
        )
        .eq("profile_id", driverProfileId)
        .maybeSingle(),
      this.getDriverAvailabilityPresence(driverProfileId),
    ]);

    if (driverResult.error) throw driverResult.error;
    if (!driverResult.data) return null;

    return {
      ...driverResult.data,
      is_online: availability?.is_online ?? false,
      is_available: availability?.is_available ?? false,
      last_location_update: availability?.last_location_update ?? null,
    };
  }

  async getDriverVerificationStatus(driverProfileId: string): Promise<{
    is_verified: boolean;
    is_online: boolean;
    subscription_active: boolean;
  }> {
    // Erro propaga (onda291b): {false,false,false} afirmava "nao
    // verificado/offline/sem assinatura" a partir de falha de leitura.
    const [driverResult, availability] = await Promise.all([
      db
        .from<DriverVerificationStatusRow>("driver_data")
        .select("is_verified, subscription_active")
        .eq("profile_id", driverProfileId)
        .maybeSingle(),
      this.getDriverAvailabilityPresence(driverProfileId),
    ]);

    if (driverResult.error) throw driverResult.error;
    return {
      is_verified: driverResult.data?.is_verified ?? false,
      is_online: availability?.is_online ?? false,
      subscription_active: driverResult.data?.subscription_active ?? false,
    };
  }

  async getDriverEarnings(driverProfileId: string, days = 30): Promise<number> {
    // Erro de leitura não é R$ 0: propaga (a página mostra "Nao informado",
    // nunca zero inventado). Zero provado continua 0. Identidade em branco
    // e janela não provada recusam antes do broker.
    if (typeof driverProfileId !== "string" || driverProfileId.trim().length === 0) {
      throw new Error("getDriverEarnings requires a proven driver profile id");
    }
    if (typeof days !== "number" || !Number.isFinite(days) || days <= 0) {
      throw new Error("getDriverEarnings requires a proven positive day window");
    }
    try {
      const since = new Date();
      since.setDate(since.getDate() - days);
      return await DriverEarningsReadService.total(driverProfileId, {
        sinceIso: since.toISOString(),
      });
    } catch (error) {
      logger.error("mobilityService.getDriverEarnings", error as Error);
      throw error;
    }
  }

}

export const mobilityService = new MobilityServiceInstance();
