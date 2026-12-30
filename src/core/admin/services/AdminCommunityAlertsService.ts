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


const ALERT_CATEGORIES: ReadonlySet<string> = new Set([
  "tiroteio_disparos", "assalto_em_andamento", "tentativa_de_invasao",
  "incendio_explosao", "acidente_grave", "alagamento_deslizamento",
  "risco_na_via", "pessoa_vulneravel_em_risco",
]);
const ALERT_STATUSES: ReadonlySet<string> = new Set(["ativo", "encerrado", "expirado", "removido"]);
const REPORT_REASONS: ReadonlySet<string> = new Set([
  "false_alert", "promotes_crime", "identifies_person", "monitors_operation",
  "hate_speech", "spam", "other",
]);

function fail(ctx: string): never {
  throw new Error(`AdminCommunityAlertsService.${ctx}: resposta invalida do servidor`);
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function requireCount(v: unknown, ctx: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) fail(ctx);
  return v as number;
}
function requireRows<T>(data: unknown, ctx: string): T[] {
  if (!Array.isArray(data)) fail(ctx);
  const seen = new Set<string>();
  for (const row of data as unknown[]) {
    if (!isRecord(row) || typeof row.id !== "string" || row.id.length === 0) fail(ctx);
    if (seen.has(row.id)) fail(ctx);
    seen.add(row.id);
  }
  return data as T[];
}
function requireAlertRow(row: CommunityAlertWithRelationsRow, ctx: string): void {
  if (!ALERT_CATEGORIES.has(row.type) || !ALERT_STATUSES.has(row.status)) fail(ctx);
  if (typeof row.under_review !== "boolean") fail(ctx);
  requireCount(row.report_count, ctx);
  if (typeof row.created_at !== "string" || row.created_at.length === 0) fail(ctx);
}
function requireReportRow(row: CommunityAlertReportWithRelationsRow, ctx: string): void {
  if (typeof row.alert_id !== "string" || row.alert_id.length === 0) fail(ctx);
  if (!REPORT_REASONS.has(row.reason)) fail(ctx);
  if (typeof row.created_at !== "string" || row.created_at.length === 0) fail(ctx);
}
function parseStatsAggregate(data: unknown, ctx: string): Required<Omit<CommunityAlertAdminStatsRpc, "categories">> & { categories: Record<string, number> } {
  if (!isRecord(data)) fail(ctx);
  const parsed = {
    total: requireCount(data.total, ctx),
    active: requireCount(data.active, ctx),
    ended: requireCount(data.ended, ctx),
    expired: requireCount(data.expired, ctx),
    removed: requireCount(data.removed, ctx),
    under_review: requireCount(data.under_review, ctx),
    total_reports: requireCount(data.total_reports, ctx),
    categories: {} as Record<string, number>,
  };
  if (parsed.under_review > parsed.active) fail(ctx);
  if (!isRecord(data.categories)) fail(ctx);
  for (const [key, value] of Object.entries(data.categories)) {
    if (!ALERT_CATEGORIES.has(key)) fail(ctx);
    parsed.categories[key] = requireCount(value, ctx);
  }
  return parsed;
}

class AdminCommunityAlertsServiceClass {
  private readonly tableName = "community_alerts";
  private readonly reportsTable = "community_alert_reports";
  private readonly blockedTermsTable = "alert_blocked_terms";

  async getStats(): Promise<AlertStats> {
    const { data, error } = await supabase.rpc("get_community_alert_admin_stats");
    if (error) throw error;
    const a = parseStatsAggregate(data, "getStats");
    return {
      total: a.total, active: a.active, ended: a.ended, expired: a.expired,
      removed: a.removed, underReview: a.under_review, totalReports: a.total_reports,
      avgReportsPerAlert: a.total > 0 ? Math.round((a.total_reports / a.total) * 10) / 10 : 0,
    };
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
      const rows = requireRows<CommunityAlertWithRelationsRow>(data, "getAllAlerts");
      const total = requireCount(count, "getAllAlerts");
      if (rows.length > safeLimit || total < from + rows.length) fail("getAllAlerts");
      if (total > from && rows.length === 0) fail("getAllAlerts");
      for (const row of rows) {
        requireAlertRow(row, "getAllAlerts");
        if (status && row.status !== status) fail("getAllAlerts");
        if (category && row.type !== category) fail("getAllAlerts");
        if (underReview !== undefined && row.under_review !== underReview) fail("getAllAlerts");
        if (city && row.city !== city) fail("getAllAlerts");
        if (neighborhood && row.neighborhood_display !== neighborhood) fail("getAllAlerts");
      }
      const reportsByAlert = await this.getReportsForAlerts(rows.map((alert) => alert.id));
      const alertsWithReports = rows.map((alert) =>
        mapAlertWithDetailsRow(alert, reportsByAlert.get(alert.id) ?? []),
      );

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

      const rows = requireRows<CommunityAlertWithRelationsRow>(data, "getAlertsUnderReview");
      for (const row of rows) {
        requireAlertRow(row, "getAlertsUnderReview");
        if (row.under_review !== true || row.status !== "ativo") fail("getAlertsUnderReview");
      }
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
    const { data, error } = await supabase.rpc("list_community_alert_audit", {
      p_alert_id: alertId,
      p_limit: 200,
    });
    if (error) throw error;
    const rows = requireRows<CommunityAlertAuditRow>(data, "getAuditLog");
    for (const row of rows) {
      if (row.alert_id !== alertId || typeof row.action_type !== "string" || row.action_type.length === 0) fail("getAuditLog");
      if (typeof row.created_at !== "string" || row.created_at.length === 0) fail("getAuditLog");
    }
    return rows;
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
      const rows = requireRows<BlockedTermRow>(data, "getBlockedTerms");
      for (const row of rows) {
        if (typeof row.term !== "string" || row.term.length === 0) fail("getBlockedTerms");
        if (typeof row.is_active !== "boolean") fail("getBlockedTerms");
      }
      return rows as BlockedTerm[];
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
        .select("id, term, is_active");
      if (error) throw error;
      // Ack exato: exatamente a linha criada, do termo comandado e ativa.
      const rows = (data ?? []) as Array<Partial<BlockedTerm>>;
      return (
        Array.isArray(data) &&
        rows.length === 1 &&
        typeof rows[0].id === "string" &&
        rows[0].id.length > 0 &&
        rows[0].term === payload.term &&
        rows[0].is_active === true
      );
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
      // Ack exato: exatamente o termo comandado foi removido.
      const rows = (data ?? []) as Array<Partial<BlockedTerm>>;
      return Array.isArray(data) && rows.length === 1 && rows[0].id === termId;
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
        .select("id, is_active");

      if (error) throw error;
      // Ack exato: exatamente o termo comandado, no estado comandado.
      const rows = (data ?? []) as Array<Partial<BlockedTerm>>;
      return (
        Array.isArray(data) &&
        rows.length === 1 &&
        rows[0].id === termId &&
        rows[0].is_active === isActive
      );
    } catch (error) {
      logger.error("AdminCommunityAlertsService.toggleBlockedTerm", error);
      return false;
    }
  }

  async getTopReportedAlerts(limit = 10): Promise<AlertWithDetails[]> {
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const { data, error } = await db
      .from<CommunityAlertWithRelationsRow>(this.tableName)
      .select(`*, author_profile:profiles!community_alerts_profile_id_fkey(display_name, avatar_url)`)
      .gt("report_count", 0)
      .order("report_count", { ascending: false })
      .limit(safeLimit);
    if (error) throw error;
    const rows = requireRows<CommunityAlertWithRelationsRow>(data, "getTopReportedAlerts");
    if (rows.length > safeLimit) fail("getTopReportedAlerts");
    for (const row of rows) {
      requireAlertRow(row, "getTopReportedAlerts");
      if (row.report_count <= 0) fail("getTopReportedAlerts");
    }
    const reportsByAlert = await this.getReportsForAlerts(rows.map((a) => a.id));
    return rows.map((a) => mapAlertWithDetailsRow(a, reportsByAlert.get(a.id) ?? []));
  }

  async getStatsByCategory(): Promise<Record<AlertCategory, number>> {
    const { data, error } = await supabase.rpc("get_community_alert_admin_stats");
    if (error) throw error;
    return parseStatsAggregate(data, "getStatsByCategory").categories as Record<AlertCategory, number>;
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
    const rows = requireRows<CommunityAlertReportWithRelationsRow>(data, "getReportsForAlerts");
    const allowed = new Set(uniqueAlertIds);
    for (const row of rows) {
      requireReportRow(row, "getReportsForAlerts");
      if (!allowed.has(row.alert_id)) fail("getReportsForAlerts");
    }

    for (const row of rows) {
      const reports = result.get(row.alert_id) ?? [];
      reports.push(mapAlertReportRow(row));
      result.set(row.alert_id, reports);
    }

    return result;
  }
}

export const adminCommunityAlertsService = new AdminCommunityAlertsServiceClass();
