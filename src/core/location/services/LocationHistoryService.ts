/**
 * LocationService - SSOT para localização e áreas de serviço
 *
 * Responsável por:
 * - Histórico de localização GPS
 * - Residências de usuários
 * - Áreas de serviço de profissionais
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { residenceService } from "@/core/residence/services/ResidenceService";
import { serviceAreasService, type ServiceArea } from "@/core/service-areas";

type ErrorLike = {
  code?: string | null;
  message?: string | null;
};

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike | null;
};

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  insert(values: Record<string, unknown> | ReadonlyArray<Record<string, unknown>>): TableClient<TRow>;
  limit(value: number): TableClient<TRow>;
  lt(column: string, value: string): TableClient<TRow>;
  order(column: string, options?: { ascending?: boolean }): TableClient<TRow>;
  select(columns?: string): TableClient<TRow>;
  single(): Promise<SingleQueryPayload<TRow>>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
};

type LocationHistoryDbClient = {
  from<TRow>(table: string): TableClient<TRow>;
};

type LocationHistoryRow = {
  accuracy: number | null;
  created_at: string;
  id: string;
  latitude: number;
  longitude: number;
  profile_id: string;
  timestamp: string;
};

type LocationHistoryInsert = {
  accuracy?: number;
  latitude: number;
  longitude: number;
  profile_id: string;
  timestamp: string;
};

const locationHistoryDb = supabase as unknown as LocationHistoryDbClient;

/** Projeção explícita do contrato LocationHistory — nunca `select("*")` em dado pessoal GPS. */
const LOCATION_HISTORY_COLUMNS =
  "id,profile_id,latitude,longitude,accuracy,timestamp,created_at";

/** Teto de página do PostgREST: limit acima disso truncaria silenciosamente. */
export const LOCATION_HISTORY_MAX_LIMIT = 1000;
const LOCATION_HISTORY_DEFAULT_LIMIT = 100;

function normalizeHistoryLimit(limit: number): number {
  if (!Number.isFinite(limit)) return LOCATION_HISTORY_DEFAULT_LIMIT;
  return Math.min(LOCATION_HISTORY_MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

function mapLocationHistoryRow(row: LocationHistoryRow): LocationHistory {
  return {
    ...row,
    accuracy: row.accuracy ?? undefined,
  };
}

export interface LocationHistory {
  id: string;
  profile_id: string;
  latitude: number;
  longitude: number;
  accuracy?: number;
  timestamp: string;
  created_at: string;
}

export interface UserResidence {
  id: string;
  user_id: string;
  neighborhood: string;
  city: string;
  state?: string;
  street?: string;
  is_primary?: boolean;
}

export interface ProfileLocation {
  neighborhood: string;
  city: string;
  state?: string;
  isPrimary?: boolean;
}

class LocationServiceClass {
  private readonly db = locationHistoryDb;
  /**
   * Salva localização no histórico
   */
  async saveLocation(
    locationData: Omit<LocationHistory, "id" | "created_at">,
  ): Promise<LocationHistory | null> {
    const payload: LocationHistoryInsert = { ...locationData };
    const { data, error } = await this.db
      .from<LocationHistoryRow>("location_history")
      .insert([payload])
      .select(LOCATION_HISTORY_COLUMNS)
      .single();

    if (error) {
      logger.error("Error saving location:", error);
      throw error;
    }
    return data ? mapLocationHistoryRow(data) : null;
  }

  /**
   * Busca histórico de localização de um perfil
   */
  async getLocationHistory(
    profileId: string,
    limit: number = 100,
  ): Promise<LocationHistory[]> {
    const { data, error } = await this.db
      .from<LocationHistoryRow>("location_history")
      .select(LOCATION_HISTORY_COLUMNS)
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(normalizeHistoryLimit(limit));

    if (error) {
      logger.error("Error fetching location history:", error);
      throw error;
    }
    return (data || []).map(mapLocationHistoryRow);
  }

  /**
   * Busca última localização conhecida
   */
  async getLastLocation(profileId: string): Promise<LocationHistory | null> {
    const { data, error } = await this.db
      .from<LocationHistoryRow>("location_history")
      .select(LOCATION_HISTORY_COLUMNS)
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      logger.error("Error fetching last location:", error);
      throw error;
    }
    return data ? mapLocationHistoryRow(data) : null;
  }

  /**
   * Remove o histórico antigo DO PRÓPRIO perfil (limpeza).
   *
   * O filtro de perfil é obrigatório: sem ele o delete dependia só da RLS
   * de `location_history` (dado pessoal GPS) e, com policy permissiva,
   * apagaria o histórico de todos. Limpeza global/administrativa não é
   * operação de cliente — se um dia existir, é job server-side com
   * service_role, nunca este método. Erro lança (erro ≠ `false`): o
   * `onError` de `useCleanOldLocationHistory` era código morto e o toast
   * de sucesso disparava mesmo em falha.
   */
  async cleanOldHistory(profileId: string, daysOld: number = 30): Promise<true> {
    if (!profileId?.trim()) {
      throw new Error("cleanOldHistory exige profileId: delete sem escopo é proibido");
    }
    if (!Number.isFinite(daysOld) || daysOld < 0) {
      throw new Error("cleanOldHistory exige daysOld finito e >= 0");
    }
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - Math.floor(daysOld));

    const { error } = await this.db
      .from<LocationHistoryRow>("location_history")
      .delete()
      .eq("profile_id", profileId)
      .lt("created_at", cutoffDate.toISOString());

    if (error) {
      logger.error("Error cleaning old location history:", error);
      throw error;
    }
    return true;
  }

  /**
   * Busca residência do usuário
   */
  async getUserResidence(userId: string): Promise<UserResidence | null> {
    try {
      const primaryResidence = await residenceService.getPrimaryResidenceWithRelations(userId);
      if (!primaryResidence) return null;

      const residence = primaryResidence as {
        location?: { name?: string; full_name?: string; metadata?: { state_code?: string } };
        address?: { street?: string };
      };
      const location = residence.location;
      const address = residence.address;
      return {
        id: primaryResidence.id,
        user_id: primaryResidence.user_id,
        neighborhood: location?.name || "",
        city: location?.full_name?.split(" - ")?.[1] || location?.name || "",
        state: location?.metadata?.state_code,
        street: address?.street || undefined,
        is_primary: primaryResidence.is_primary,
      };
    } catch (error) {
      logger.error("Error fetching user residence:", error);
      return null;
    }
  }

  /**
   * Busca área de serviço primária de um perfil profissional.
   * O shape pertence ao Coverage/ServiceAreas SSOT; este serviço não mantém modelo paralelo.
   */
  async getPrimaryServiceArea(profileId: string): Promise<ServiceArea | null> {
    try {
      return await serviceAreasService.getPrimaryServiceArea(profileId);
    } catch (error) {
      logger.error("Error fetching primary service area:", error);
      return null;
    }
  }

  /**
   * Busca localização de um perfil (residência ou área de serviço)
   * @param userId - ID do usuário
   * @param profileType - Tipo do perfil ('personal' ou outro)
   * @param profileId - ID do perfil profissional (se aplicável)
   */
  async getProfileLocation(
    userId: string,
    profileType: string,
    profileId?: string,
  ): Promise<ProfileLocation | null> {
    try {
      // Perfil pessoal: busca residência com relações canônicas
      if (profileType === "personal") {
        const residence = await residenceService.getPrimaryResidenceWithRelations(userId);
        if (!residence) return null;

        const relation = residence as {
          location?: {
            name?: string;
            full_name?: string;
            metadata?: { state_code?: string };
          };
        };
        const location = relation.location;
        if (!location) return null;

        const neighborhood = location.name ?? "";
        const fullName = location.full_name ?? neighborhood;
        return {
          neighborhood,
          city: fullName.split(" - ")[1] || neighborhood,
          state: location.metadata?.state_code,
        };
      }

      // Perfis profissionais: traduz o Coverage SSOT para o view-model de localização.
      if (profileId) {
        const serviceArea = await this.getPrimaryServiceArea(profileId);
        if (!serviceArea) return null;

        return {
          neighborhood: serviceArea.locality_name || serviceArea.location_name,
          city: serviceArea.city_name || serviceArea.location_name,
          isPrimary: serviceArea.is_primary,
        };
      }

      return null;
    } catch (error) {
      logger.error("Error fetching profile location:", error);
      return null;
    }
  }
}

export const locationService = new LocationServiceClass();
export { locationService as LocationService };