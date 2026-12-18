import { supabase } from "@/integrations/supabase";
import type { Json, Tables, TablesInsert } from "@/integrations/supabase";
import { communityAlertService } from "@/core/community/alerts";
import type {
  AlertCategory,
  AlertReportReason,
  AlertStatus,
} from "@/core/community/alerts/domain/types";
import { logger } from "@/shared/utils/logger";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";
import { sanitizePostCount } from "@/shared/utils/postCounts";
import {
  fetchAllQueryRows,
  fetchAllRowsInChunks,
} from "@/shared/utils/exhaustiveRead";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  insert(values: Record<string, unknown> | readonly Record<string, unknown>[]): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  or(filter: string): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  gt(column: string, value: unknown): TableClient<TRow>;
  limit(count: number): TableClient<TRow>;
};

type AdminCommunityAlertsDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as AdminCommunityAlertsDbClient;


type CommunityAlertRow = Tables<"community_alerts">;
type CommunityAlertReportRow = Tables<"community_alert_reports">;
type BlockedTermRow = Tables<"alert_blocked_terms">;
type BlockedTermInsert = TablesInsert<"alert_blocked_terms">;

type CommunityAlertAuditRow = {
  id: string;
  alert_id: string;
  actor_id: string;
  action_type: string;
  metadata: Json | null;
  created_at: string;
};

type AlertAuthorProfile = {
  display_name?: string | null;
  avatar_url?: string | null;
};

type AlertReporterProfile = {
  display_name?: string | null;
};

type CommunityAlertWithRelationsRow = CommunityAlertRow & {
  author_profile?: AlertAuthorProfile | null;
};

type CommunityAlertReportWithRelationsRow = CommunityAlertReportRow & {
  reporter_profile?: AlertReporterProfile | null;
};

type CommunityAlertAdminStatsRpc = {
  total?: number;
  active?: number;
  ended?: number;
  expired?: number;
  removed?: number;
  under_review?: number;
  total_reports?: number;
  categories?: Partial<Record<AlertCategory, number>>;
};

interface CommunityAlert {
  id: string;
  author_profile_id?: string;
  category: AlertCategory;
  status: AlertStatus;
  location_id: string;
  latitude: number | null;
  longitude: number | null;
  neighborhood_display: string | null;
  city: string | null;
  description: string;
  report_count: number;
  under_review: boolean;
  created_at: string;
  updated_at: string;
  ended_at?: string;
  removed_at?: string;
  removal_reason?: string;
}

export interface AlertStats {
  total: number;
  active: number;
  ended: number;
  expired: number;
  removed: number;
  underReview: number;
  totalReports: number;
  avgReportsPerAlert: number;
}

export interface AlertWithDetails extends CommunityAlert {
  author_profile?: {
    display_name: string;
    avatar_url?: string;
  };
  reports?: Array<{
    id: string;
    reason: AlertReportReason;
    created_at: string;
    reporter_profile?: {
      display_name: string;
    };
  }>;
}

export interface AlertFilters {
  status?: AlertStatus;
  category?: AlertCategory;
  underReview?: boolean;
  city?: string;
  neighborhood?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface BlockedTerm {
  id: string;
  term: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

function mapAlertRow(row: CommunityAlertRow): CommunityAlert {
  return {
    id: row.id,
    author_profile_id: row.profile_id,
    category: row.type as AlertCategory,
    status: row.status as AlertStatus,
    location_id: row.location_id ?? "",
    latitude: row.latitude,
    longitude: row.longitude,
    neighborhood_display: row.neighborhood_display,
    city: row.city,
    description: row.description ?? "",
    report_count: sanitizePostCount(row.report_count),
    under_review: row.under_review,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ended_at: undefined,
    removed_at: row.removed_at ?? undefined,
    removal_reason: row.removal_reason ?? undefined,
  };
}

function mapAlertWithDetailsRow(
  row: CommunityAlertWithRelationsRow,
  reports: AlertWithDetails["reports"] = [],
): AlertWithDetails {
  const base = mapAlertRow(row);
  return {
    ...base,
    author_profile: row.author_profile?.display_name
      ? {
          display_name: row.author_profile.display_name,
          avatar_url: row.author_profile.avatar_url ?? undefined,
        }
      : undefined,
    reports,
  };
}

function mapAlertReportRow(
  row: CommunityAlertReportWithRelationsRow,
): NonNullable<AlertWithDetails["reports"]>[number] {
  return {
    id: row.id,
    reason: row.reason as AlertReportReason,
    created_at: row.created_at,
    reporter_profile: row.reporter_profile?.display_name
      ? { display_name: row.reporter_profile.display_name }
      : undefined,
  };
}

class AdminCommunityAlertsServiceClass {
  private readonly tableName = "community_alerts";
  private readonly reportsTable = "community_alert_reports";
  private readonly blockedTermsTable = "alert_blocked_terms";

  async getStats(): Promise<AlertStats> {
    try {
      const { data, error } = await supabase.rpc("get_community_alert_admin_stats");

      if (error) throw error;
      const aggregate = (data ?? {}) as CommunityAlertAdminStatsRpc;
      const total = aggregate.total ?? 0;
      const totalReports = aggregate.total_reports ?? 0;
      const stats: AlertStats = {
        total,
        active: aggregate.active ?? 0,
        ended: aggregate.ended ?? 0,
        expired: aggregate.expired ?? 0,
        removed: aggregate.removed ?? 0,
        underReview: aggregate.under_review ?? 0,
        totalReports,
        avgReportsPerAlert:
          total > 0 ? Math.round((totalReports / total) * 10) / 10 : 0,
      };

      logger.info("AdminCommunityAlertsService.getStats", stats);
      return stats;
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getStats", error);
      // Erro nao e estatistica zerada: propaga p/ pagina mostrar erro+retry.
      throw error;
    }
  }

  async getAllAlerts(filters: AlertFilters = {}): Promise<{
    data: AlertWithDetails[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    try {
      const {
        status,
        category,
        underReview,
        city,
        neighborhood,
        search,
        page = 1,
        limit = 20,
      } = filters;
      const safePage = Math.max(1, Math.floor(page));
      const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));

      let query = db.from<CommunityAlertWithRelationsRow>(this.tableName).select(
        `
        *,
        author_profile:profiles!community_alerts_profile_id_fkey(
          display_name,
          avatar_url
        )
        `,
        { count: "exact" },
      );

      if (status) query = query.eq("status", status);
      if (category) query = query.eq("type", category);
      if (underReview !== undefined) query = query.eq("under_review", underReview);
      if (city) query = query.eq("city", city);
      if (neighborhood) query = query.eq("neighborhood_display", neighborhood);

      if (search) {
        const searchFilter = buildSafeOrILikeFilter(["description", "neighborhood_display"], search);
        if (searchFilter) query = query.or(searchFilter);
      }

      const from = (safePage - 1) * safeLimit;
      const to = from + safeLimit - 1;

      const { data, error, count } = await query.order("created_at", { ascending: false }).range(from, to);
      if (error) throw error;

      const rows = data || [];
      const reportsByAlert = await this.getReportsForAlerts(rows.map((alert) => alert.id));
      const alertsWithReports = rows.map((alert) =>
        mapAlertWithDetailsRow(alert, reportsByAlert.get(alert.id) ?? []),
      );

      const total = count || 0;
      return {
        data: alertsWithReports,
        total,
        page: safePage,
        totalPages: Math.ceil(total / safeLimit),
      };
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getAllAlerts", error);
      throw error;
    }
  }

  async getAlertsUnderReview(): Promise<AlertWithDetails[]> {
    try {
      // Fila completa, sem teto silencioso (antes .limit(100)): o
      // selo da aba mostra o total exato das stats e a lista
      // renderiza o array inteiro — pagina com range ate esgotar,
      // ordem estavel report_count desc + desempate por id desc.
      const { data, error } = await fetchAllQueryRows<CommunityAlertWithRelationsRow>(
        () =>
          db
            .from<CommunityAlertWithRelationsRow>(this.tableName)
            .select(
              `
              *,
              author_profile:profiles!community_alerts_profile_id_fkey(
                display_name,
                avatar_url
              )
              `,
            )
            .eq("under_review", true)
            .in("status", ["ativo"])
            .order("report_count", { ascending: false })
            .order("id", { ascending: false }),
      );

      if (error) throw error;

      const rows = data || [];
      const reportsByAlert = await this.getReportsForAlerts(rows.map((alert) => alert.id));
      return rows.map((alert) =>
        mapAlertWithDetailsRow(alert, reportsByAlert.get(alert.id) ?? []),
      );
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getAlertsUnderReview", error);
      throw error;
    }
  }

  async getAlertReports(alertId: string): Promise<NonNullable<AlertWithDetails["reports"]>> {
    try {
      // Todas as denuncias do alerta, sem o corte de 100: reusa a
      // leitura exaustiva das listagens (mesma ordem e postura de erro).
      const reports = await this.getReportsForAlerts([alertId]);
      return reports.get(alertId) ?? [];
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getAlertReports", error);
      throw error;
    }
  }

  async removeAlert(alertId: string, reason: string): Promise<boolean> {
    return communityAlertService.removeAlert(alertId, reason);
  }

  async clearUnderReview(alertId: string): Promise<boolean> {
    return communityAlertService.clearUnderReview(alertId);
  }

  async endAlert(alertId: string): Promise<boolean> {
    return communityAlertService.endAlert(alertId);
  }

  async getAuditLog(alertId: string): Promise<CommunityAlertAuditRow[]> {
    try {
      const { data, error } = await supabase.rpc("list_community_alert_audit", {
        p_alert_id: alertId,
        p_limit: 200,
      });

      if (error) throw error;
      return (data ?? []) as CommunityAlertAuditRow[];
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getAuditLog", error);
      throw error;
    }
  }

  async getBlockedTerms(): Promise<BlockedTerm[]> {
    try {
      // Lista completa, sem teto silencioso (antes .limit(500)):
      // termo alem do corte continuava valendo no banco, invisivel
      // para quem administra a lista. Pagina ate esgotar, ordem
      // estavel term asc + desempate por id.
      const { data, error } = await fetchAllQueryRows<BlockedTermRow>(() =>
        db
          .from<BlockedTermRow>(this.blockedTermsTable)
          .select("*")
          .order("term", { ascending: true })
          .order("id", { ascending: true }),
      );

      if (error) throw error;
      return (data || []) as BlockedTerm[];
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getBlockedTerms", error);
      throw error;
    }
  }

  async addBlockedTerm(term: string): Promise<boolean> {
    try {
      const payload: BlockedTermInsert = {
        term: term.toLowerCase().trim(),
        is_active: true,
      };

      const { data, error } = await db
        .from<BlockedTermRow>(this.blockedTermsTable)
        .insert(payload)
        .select("id");
      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    } catch (error) {
      logger.error("AdminCommunityAlertsService.addBlockedTerm", error);
      return false;
    }
  }

  async removeBlockedTerm(termId: string): Promise<boolean> {
    try {
      const { data, error } = await db
        .from<BlockedTermRow>(this.blockedTermsTable)
        .delete()
        .eq("id", termId)
        .select("id");
      if (error) throw error;
      // 0 linhas com error=null (id inexistente/RLS) nao e sucesso.
      return Array.isArray(data) && data.length > 0;
    } catch (error) {
      logger.error("AdminCommunityAlertsService.removeBlockedTerm", error);
      return false;
    }
  }

  async toggleBlockedTerm(termId: string, isActive: boolean): Promise<boolean> {
    try {
      const { data, error } = await db
        .from<BlockedTermRow>(this.blockedTermsTable)
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq("id", termId)
        .select("id");

      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    } catch (error) {
      logger.error("AdminCommunityAlertsService.toggleBlockedTerm", error);
      return false;
    }
  }

  async getTopReportedAlerts(limit = 10): Promise<AlertWithDetails[]> {
    try {
      const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
      const { data, error } = await db
        .from<CommunityAlertWithRelationsRow>(this.tableName)
        .select(
          `
          *,
          author_profile:profiles!community_alerts_profile_id_fkey(
            display_name,
            avatar_url
          )
          `,
        )
        .gt("report_count", 0)
        .order("report_count", { ascending: false })
        .limit(safeLimit);

      if (error) throw error;

      const rows = data || [];
      const reportsByAlert = await this.getReportsForAlerts(rows.map((alert) => alert.id));
      return rows.map((alert) =>
        mapAlertWithDetailsRow(alert, reportsByAlert.get(alert.id) ?? []),
      );
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getTopReportedAlerts", error);
      throw error;
    }
  }

  async getStatsByCategory(): Promise<Record<AlertCategory, number>> {
    try {
      const { data, error } = await supabase.rpc("get_community_alert_admin_stats");

      if (error) throw error;
      const aggregate = (data ?? {}) as CommunityAlertAdminStatsRpc;
      return (aggregate.categories ?? {}) as Record<AlertCategory, number>;
    } catch (error) {
      logger.error("AdminCommunityAlertsService.getStatsByCategory", error);
      throw error;
    }
  }

  private async getReportsForAlerts(
    alertIds: string[],
  ): Promise<Map<string, NonNullable<AlertWithDetails["reports"]>>> {
    const result = new Map<string, NonNullable<AlertWithDetails["reports"]>>();
    const uniqueAlertIds = [...new Set(alertIds)];
    if (uniqueAlertIds.length === 0) return result;

    // Sem teto silencioso (antes: 100 alertas, 2000 denuncias no
    // total, 100 por alerta): lotes de ids, cada um paginado com
    // range ate esgotar, ordem estavel created_at desc + id desc.
    // Erro em qualquer pagina propaga — nada de lista parcial
    // disfarcada de completa.
    const { data, error } = await fetchAllRowsInChunks<
      CommunityAlertReportWithRelationsRow,
      string
    >(uniqueAlertIds, (chunk, from, to) =>
      db
        .from<CommunityAlertReportWithRelationsRow>(this.reportsTable)
        .select(
          `
          *,
          reporter_profile:profiles!community_alert_reports_reporter_id_fkey(
            display_name
          )
          `,
        )
        .in("alert_id", chunk)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    );

    if (error) throw error;

    for (const row of data || []) {
      const reports = result.get(row.alert_id) ?? [];
      reports.push(mapAlertReportRow(row));
      result.set(row.alert_id, reports);
    }

    return result;
  }
}

export const adminCommunityAlertsService = new AdminCommunityAlertsServiceClass();
