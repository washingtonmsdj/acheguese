/**
 * CommunityAlertService - SSOT for community alerts data access.
 *
 * Rules:
 * - No direct DB access outside this service
 * - Creation must happen via community-rpc
 * - Hooks should only orchestrate loading/error state
 * - Reads rethrow on error (erro ≠ vazio/0/não-encontrado); only a
 *   legitimate empty result or missing territory resolves empty
 */

import { supabase } from "@/integrations/supabase";
import type { Database } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { sanitizePostCount } from "@/shared/utils/postCounts";
import { CommunityRpcService } from "@/core/community/services/CommunityRpcService";
import { ALERT_EXPIRY_MINUTES } from "../config/alertConfig";
import {
  ALERT_CATEGORY_VALUES,
  ALERT_RPC_ERROR_VALUES,
  ALERT_STATUS_VALUES,
} from "../domain/types";
import type {
  AlertCategory,
  AlertFeedFilters,
  AlertRpcResult,
  AlertStatus,
  CommunityAlertPublic,
  CreateAlertPayload,
  UpdateAlertPayload,
} from "../domain/types";

type CommunityAlertsRow = Pick<
  Database["public"]["Tables"]["community_alerts"]["Row"],
  | "id"
  | "profile_id"
  | "type"
  | "status"
  | "location_id"
  | "latitude"
  | "longitude"
  | "neighborhood_display"
  | "city"
  | "title"
  | "description"
  | "report_count"
  | "edit_count"
  | "created_at"
  | "updated_at"
  | "removed_at"
>;
/**
 * A RPC devolve `{success:true, alert_id}` ou `{error:<codigo>}`.
 * Qualquer outra forma nao prova persistencia: sucesso sem alert_id
 * viraria tela de sucesso falsa num alerta de risco real, e codigo
 * fora do conjunto fechado nao tem mensagem honesta no modal.
 */
function parseCreateAlertResult(raw: unknown): AlertRpcResult {
  if (raw !== null && typeof raw === "object") {
    const result = raw as Record<string, unknown>;
    if (
      result.success === true &&
      typeof result.alert_id === "string" &&
      result.alert_id.length > 0
    ) {
      return { success: true, alert_id: result.alert_id };
    }
    if (
      typeof result.error === "string" &&
      (ALERT_RPC_ERROR_VALUES as readonly string[]).includes(result.error)
    ) {
      return { error: result.error as AlertRpcResult["error"] };
    }
  }
  logger.error("CommunityAlertService.createAlert malformed RPC result", raw);
  return { error: "internal_error" };
}

class CommunityAlertServiceClass {
  private readonly TABLE = "community_alerts";
  private readonly DB_SELECT = `
    id,
    profile_id,
    type,
    status,
    location_id,
    latitude,
    longitude,
    neighborhood_display,
    city,
    title,
    description,
    report_count,
    edit_count,
    created_at,
    updated_at,
    removed_at
  `;
  private readonly DEFAULT_LIMIT = 50;
  private readonly DEFAULT_SPATIAL_LIMIT = 200;

  private readonly FALLBACK_CATEGORY: AlertCategory = "risco_na_via";

  async getCountByProfile(profileId: string): Promise<number> {
    try {
      const { count, error } = await supabase
        .from(this.TABLE)
        .select("id", { count: "exact", head: true })
        .eq("profile_id", profileId);

      if (error) throw error;
      return count ?? 0;
    } catch (error) {
      logger.error(
        "CommunityAlertService.getCountByProfile",
        error,
        this._errorContext(error)
      );
      throw error;
    }
  }

  // --------------------------------------------------------------------------
  // Reads
  // --------------------------------------------------------------------------

  async getAlerts(filters: AlertFeedFilters): Promise<CommunityAlertPublic[]> {
    try {
      const requestedLimit = Math.min(
        Math.max(filters.limit ?? this.DEFAULT_LIMIT, 1),
        100,
      );

      // Onda 311B: "ativo e não removido" é filtro da consulta, antes
      // do limit. Filtrar no cliente depois de buscar 3x escondia o
      // alerta ativo mais antigo atrás de encerrados/removidos
      // recentes e o feed afirmava vazio havendo alerta ativo.
      let query = supabase
        .from(this.TABLE)
        .select(this.DB_SELECT)
        .eq("status", "ativo")
        .is("removed_at", null)
        .order("created_at", { ascending: false })
        .limit(requestedLimit);

      if (filters.location_id) {
        query = query.eq("location_id", filters.location_id);
      } else if (filters.location_ids && filters.location_ids.length > 0) {
        query = query.in("location_id", filters.location_ids);
      }

      if (filters.category) {
        query = query.eq("type", filters.category);
      }

      const { data, error } = await query;
      if (error) throw error;

      // TTL vencido projeta 'expirado' em _toPublic: fora do feed de
      // ativos (mesmo filtro do mapa), nunca afirmado como vigente.
      return this._toPublicList(data).filter(
        (alert) => alert.status === "ativo",
      );
    } catch (error) {
      logger.error(
        "CommunityAlertService.getAlerts",
        error,
        this._errorContext(error)
      );
      // Erro != vazio (onda 29): propagar p/ o React Query entrar em
      // isError. Retornar [] fazia feed/mapa exibirem "nenhum alerta
      // ativo" durante queda/RLS — falsa calmaria no módulo de segurança.
      throw error;
    }
  }

  async getByTerritory(
    territoryFilter: import("@/core/location/types").TerritoryFilter,
    options: { category?: import("../domain/types").AlertCategory; limit?: number } = {}
  ): Promise<CommunityAlertPublic[]> {
    const { category, limit = this.DEFAULT_LIMIT } = options;
    const filters: AlertFeedFilters = { limit };

    if (territoryFilter.scope === "location") {
      filters.location_id = territoryFilter.location_id;
    } else if (territoryFilter.scope === "group") {
      filters.location_ids = territoryFilter.location_ids;
    } else {
      return [];
    }

    if (category) filters.category = category;
    return this.getAlerts(filters);
  }

  async getAlertById(alertId: string): Promise<CommunityAlertPublic | null> {
    try {
      const { data, error } = await supabase
        .from(this.TABLE)
        .select(this.DB_SELECT)
        .eq("id", alertId)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;
      return this._toPublic(data);
    } catch (error) {
      logger.error(
        "CommunityAlertService.getAlertById",
        error,
        this._errorContext(error)
      );
      throw error;
    }
  }

  async getAlertsByProfile(
    profileId: string,
    limit = 20
  ): Promise<CommunityAlertPublic[]> {
    try {
      const { data, error } = await supabase
        .from(this.TABLE)
        .select(this.DB_SELECT)
        .eq("profile_id", profileId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;
      return this._toPublicList(data).slice(0, limit);
    } catch (error) {
      logger.error(
        "CommunityAlertService.getAlertsByProfile",
        error,
        this._errorContext(error)
      );
      throw error;
    }
  }

  // --------------------------------------------------------------------------
  // Create / Update / End / Remove
  // --------------------------------------------------------------------------

  async createAlert(payload: CreateAlertPayload): Promise<AlertRpcResult> {
    try {
      const raw = await CommunityRpcService.createAlert<unknown>(
        payload as unknown as Record<string, unknown>,
      );
      return parseCreateAlertResult(raw);
    } catch (error) {
      logger.error(
        "CommunityAlertService.createAlert",
        error,
        this._errorContext(error)
      );
      return { error: "internal_error", detail: String(error) };
    }
  }

  async updateAlert(alertId: string, payload: UpdateAlertPayload): Promise<boolean> {
    return this._mutateAlert("update", alertId, {
      p_description: payload.description ?? null,
      p_still_risky: payload.still_risky ?? null,
    });
  }

  async endAlert(alertId: string): Promise<boolean> {
    return this._mutateAlert("end", alertId);
  }

  async removeAlert(alertId: string, reason: string): Promise<boolean> {
    return this._mutateAlert("remove", alertId, { p_reason: reason });
  }

  async clearUnderReview(alertId: string): Promise<boolean> {
    return this._mutateAlert("clear_review", alertId);
  }

  // --------------------------------------------------------------------------
  // Spatial search (map)
  // --------------------------------------------------------------------------

  async getBySpatialRadius(
    center: [number, number],
    radiusMeters: number,
    options: {
      limit?: number;
      territoryFilter?: import("@/core/location/types").TerritoryFilter;
    } = {}
  ): Promise<CommunityAlertPublic[]> {
    const [centerLat, centerLng] = center;
    const { territoryFilter } = options;
    const requestedLimit = options.limit ?? this.DEFAULT_SPATIAL_LIMIT;
    const fetchLimit = Math.min(requestedLimit * 3, 600);

    try {
      if (territoryFilter?.scope === "none") return [];

      // Onda 311B: mesmo filtro ativo/não-removido na consulta; a
      // janela maior segue só pelo filtro de distância no cliente.
      // Caixa delimitadora do raio na consulta, antes do limit: sem
      // ela, os alertas recentes longe do centro ocupam a janela
      // inteira e um alerta dentro do raio some do mapa. O filtro
      // fino de distância abaixo continua decidindo (cantos da caixa
      // ficam fora do círculo).
      const latDelta = radiusMeters / 111_194.93;
      const cosLat = Math.cos((centerLat * Math.PI) / 180);
      const lngDelta =
        Math.abs(cosLat) > 1e-6 ? latDelta / Math.abs(cosLat) : 180;

      let query = supabase
        .from(this.TABLE)
        .select(this.DB_SELECT)
        .eq("status", "ativo")
        .is("removed_at", null)
        .not("latitude", "is", null)
        .not("longitude", "is", null)
        .gte("latitude", Math.max(centerLat - latDelta, -90))
        .lte("latitude", Math.min(centerLat + latDelta, 90));

      // Caixa cruzando o antimeridiano (ou cobrindo o polo): filtro
      // de longitude com gte/lte esconderia o outro lado — sem ele,
      // a distância fina no cliente decide.
      if (centerLng - lngDelta >= -180 && centerLng + lngDelta <= 180) {
        query = query
          .gte("longitude", centerLng - lngDelta)
          .lte("longitude", centerLng + lngDelta);
      }

      query = query
        .order("created_at", { ascending: false })
        .limit(fetchLimit);

      if (territoryFilter?.scope === "location") {
        query = query.eq("location_id", territoryFilter.location_id);
      } else if (
        territoryFilter?.scope === "group" &&
        territoryFilter.location_ids.length > 0
      ) {
        query = query.in("location_id", territoryFilter.location_ids);
      }

      const { data, error } = await query;
      if (error) throw error;

      return this._toPublicList(data)
        .filter((alert) => alert.status === "ativo")
        .filter((alert) => {
          if (alert.latitude == null || alert.longitude == null) return false;
          const distance = this._calculateDistance(
            centerLat,
            centerLng,
            alert.latitude,
            alert.longitude
          );
          return distance <= radiusMeters;
        })
        .slice(0, requestedLimit);
    } catch (error) {
      logger.error(
        "CommunityAlertService.getBySpatialRadius",
        error,
        this._errorContext(error)
      );
      // Erro != vazio (onda 29): propagar p/ o React Query entrar em
      // isError. Retornar [] fazia feed/mapa exibirem "nenhum alerta
      // ativo" durante queda/RLS — falsa calmaria no módulo de segurança.
      throw error;
    }
  }

  // --------------------------------------------------------------------------
  // Internal helpers
  // --------------------------------------------------------------------------

  private async _mutateAlert(
    action: "update" | "end" | "remove" | "clear_review",
    alertId: string,
    params: {
      p_description?: string | null;
      p_still_risky?: boolean | null;
      p_reason?: string | null;
    } = {},
  ): Promise<boolean> {
    try {
      const { error } = await supabase.rpc("mutate_community_alert", {
        p_alert_id: alertId,
        p_action: action,
        p_description: params.p_description ?? null,
        p_still_risky: params.p_still_risky ?? null,
        p_reason: params.p_reason ?? null,
      });

      if (error) throw error;
      return true;
    } catch (error) {
      logger.error("CommunityAlertService._mutateAlert", error, {
        action,
        alertId,
        ...this._errorContext(error),
      });
      return false;
    }
  }

  private _toPublicList(rows: CommunityAlertsRow[] | null): CommunityAlertPublic[] {
    return (rows ?? []).map((row) => this._toPublic(row));
  }

  private _toPublic(row: CommunityAlertsRow): CommunityAlertPublic {
    const createdAt = this._toIso(row.created_at);
    const updatedAt = this._toIso(row.updated_at, createdAt);
    const category = this._normalizeCategory(row.type);
    // TTL: fonte única é ALERT_EXPIRY_MINUTES (alertConfig). Não há
    // coluna expires_at nem transição server-side p/ 'expirado', então
    // a expiração é derivada na leitura: ativo vencido vira 'expirado'
    // aqui e feed/mapa (que filtram 'ativo') o excluem fail-closed.
    const expiresAtMs =
      new Date(createdAt).getTime() +
      ALERT_EXPIRY_MINUTES[category] * 60_000;
    const expiresAt = Number.isFinite(expiresAtMs)
      ? new Date(expiresAtMs).toISOString()
      : createdAt;
    const normalizedStatus = this._normalizeStatus(row.status, row.removed_at);
    // created_at ilegível também não afirma risco vigente (onda 316B).
    const status: AlertStatus =
      normalizedStatus === "ativo" &&
      (!Number.isFinite(expiresAtMs) || Date.now() >= expiresAtMs)
        ? "expirado"
        : normalizedStatus;
    const endedAt =
      status === "ativo"
        ? undefined
        : status === "expirado" && Number.isFinite(expiresAtMs)
          ? expiresAt
          : updatedAt;

    return {
      id: row.id,
      author_profile_id: row.profile_id,
      category,
      status,
      location_id: row.location_id ?? "",
      latitude: this._toNullableNumber(row.latitude),
      longitude: this._toNullableNumber(row.longitude),
      neighborhood_display: row.neighborhood_display,
      city: row.city,
      description: row.description?.trim() || row.title || "Alerta da comunidade",
      // Declaração do autor não é persistida (RPC descarta, sem colunas):
      // null = desconhecido. Fabricar true/"just_now"/acontecendo a
      // partir do status apresentava relato indireto como direto e
      // alerta declarado encerrado como acontecendo agora (onda 27).
      seen_personally: null,
      started_at_approx: null,
      // Ativo: desconhecido (null). Encerrado/expirado/removido: provado
      // que não está acontecendo agora (false), não desconhecido.
      is_happening_now: status === "ativo" ? null : false,
      still_risky: status === "ativo" ? null : false,
      expires_at: expiresAt,
      report_count: sanitizePostCount(row.report_count),
      edit_count: sanitizePostCount(row.edit_count),
      created_at: createdAt,
      updated_at: updatedAt,
      ended_at: endedAt,
    };
  }

  private _normalizeStatus(rawStatus: string, removedAt: string | null): AlertStatus {
    if (removedAt) return "removido";

    const normalized = rawStatus.trim().toLowerCase();
    if ((ALERT_STATUS_VALUES as readonly string[]).includes(normalized)) {
      return normalized as AlertStatus;
    }
    // Aliases legados pré-CHECK: mapa exato espelhando o CASE da
    // migration de reparo 20260825234410 (que normaliza as linhas e
    // instala o CHECK). Sem substring: valor fora do mapa é
    // desconhecido e cai fail-closed em "encerrado", nunca "ativo".
    // Quando a migration estiver aplicada e certificada, este mapa
    // pode sair e sobra só a lista canônica.
    const LEGACY_STATUS: Record<string, AlertStatus> = {
      open: "ativo",
      active: "ativo",
      in_progress: "ativo",
      resolved: "encerrado",
      closed: "encerrado",
      ended: "encerrado",
      expired: "expirado",
      removed: "removido",
      deleted: "removido",
    };
    return LEGACY_STATUS[normalized] ?? "encerrado";
  }

  private _normalizeCategory(rawType: string): AlertCategory {
    if ((ALERT_CATEGORY_VALUES as readonly string[]).includes(rawType)) {
      return rawType as AlertCategory;
    }
    return this.FALLBACK_CATEGORY;
  }

  private _toIso(value: string | null, fallback?: string): string {
    if (value) return value;
    return fallback ?? new Date().toISOString();
  }

  private _toNullableNumber(value: number | null): number | null {
    if (typeof value !== "number" || Number.isNaN(value)) return null;
    return value;
  }

  private _errorContext(error: unknown): Record<string, unknown> {
    if (!error || typeof error !== "object") {
      return { error: String(error) };
    }

    const err = error as Record<string, unknown>;
    return {
      code: err.code ?? null,
      message: err.message ?? String(error),
      details: err.details ?? null,
      hint: err.hint ?? null,
      status: err.status ?? null,
    };
  }

  private _calculateDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number {
    const earthRadius = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) *
        Math.cos(phi2) *
        Math.sin(deltaLambda / 2) *
        Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return earthRadius * c;
  }
}

export const communityAlertService = new CommunityAlertServiceClass();
