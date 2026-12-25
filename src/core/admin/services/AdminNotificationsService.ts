/**
 * AdminNotificationsService
 *
 * Cobertura administrativa oficial do dominio de notifications.
 * Mantem a leitura global no agregado admin sem reabrir acessos diretos
 * espalhados por pages e hooks.
 *
 * Honestidade de erro (onda 290A): nenhuma leitura converte falha em
 * zeros/[]/null — isso fazia o painel exibir "sem dados" com os estados
 * de erro+retry da UI mortos. Broker que lanca, payload validado e catch
 * que loga e relanca; vazio legitimo (lista vazia, settings ausentes)
 * continua vazio.
 */

import { supabase } from "@/integrations/supabase";
import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { logger } from "@/shared/utils/logger";
import { normalizeNotification } from "@/core/notifications/utils/normalizeNotification";
import { profileService } from "@/core/profiles/services/ProfileService";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";
import type {
  Notification,
  NotificationPriority,
  NotificationTypeValue,
} from "@/core/notifications/types";

type AdminProfileSummary = {
  user_id: string;
  name: string | null;
  display_name: string | null;
  username: string | null;
  profile_type: string | null;
};

type NotificationRawRow = Record<string, unknown>;

export interface AdminNotificationRecord extends Notification {
  profile?: AdminProfileSummary;
}

export interface AdminNotificationFilters {
  search?: string;
  type?: NotificationTypeValue;
  priority?: NotificationPriority;
  read?: boolean;
  includeDeleted?: boolean;
  page?: number;
  limit?: number;
}

export interface AdminNotificationStats {
  total: number;
  unread: number;
  read: number;
  deleted: number;
  highPriority: number;
  urgentPriority: number;
  last24h: number;
  last7d: number;
  uniqueUsers: number;
  byType: Record<string, number>;
  byPriority: Record<NotificationPriority, number>;
}

export interface AdminNotificationSettingsStats {
  totalUsersWithSettings: number;
  emailEnabled: number;
  pushEnabled: number;
  weeklyDigestEnabled: number;
  newMessagesEnabled: number;
  communityUpdatesEnabled: number;
  businessUpdatesEnabled: number;
}

export interface AdminNotificationListResult {
  data: AdminNotificationRecord[];
  total: number;
  page: number;
  totalPages: number;
}

export interface AdminNotificationChannelStats {
  totalPushSubscriptions: number;
  activePushSubscriptions: number;
  inactivePushSubscriptions: number;
  usersWithPushSubscriptions: number;
  emailSent24h: number;
  emailDelivered24h: number;
  emailFailed24h: number;
}

export interface AdminNotificationTemplateStat {
  template: string;
  total: number;
  sent: number;
  delivered: number;
  failed: number;
  opened: number;
  clicked: number;
  lastSentAt: string | null;
}

export interface AdminEmailDeliveryAuditFilters {
  page?: number;
  limit?: number;
  template?: string;
  status?: string;
  search?: string;
}

export interface AdminEmailDeliveryAuditRecord {
  id: string;
  userId: string | null;
  email: string;
  template: string;
  subject: string;
  status: string;
  providerId: string | null;
  errorMessage: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminEmailDeliveryAuditResult {
  data: AdminEmailDeliveryAuditRecord[];
  total: number;
  page: number;
  totalPages: number;
}

type AdminNotificationsRpcAction =
  | "getSettingsStats"
  | "getSettingsUserIds"
  | "getUserSettings"
  | "getChannelStats"
  | "getTemplateStats"
  | "getEmailDeliveryAudit";

async function invokeAdminNotificationsRpc<T>(
  action: AdminNotificationsRpcAction,
  params: Record<string, unknown> = {},
): Promise<T> {
  return invokeSupabaseBroker<T, AdminNotificationsRpcAction>({
    action,
    functionName: "admin-notifications-rpc",
    params,
    serviceName: "AdminNotificationsService",
  });
}

function invalidPayload(action: string, detail: string): Error {
  return new Error(`AdminNotificationsService.${action}: payload invalido (${detail})`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Linha unica de stats: aceita objeto ou array com 1 linha; resto e falha. */
function requireStatsRow(action: string, data: unknown): Record<string, unknown> {
  const row = Array.isArray(data) ? data[0] : data;
  if (!isRecord(row)) {
    throw invalidPayload(action, "linha de stats ausente");
  }
  return row;
}

function requireRows(action: string, data: unknown): Record<string, unknown>[] {
  if (!Array.isArray(data) || !data.every(isRecord)) {
    throw invalidPayload(action, "esperado array de linhas");
  }
  return data;
}

function requireCount(action: string, row: Record<string, unknown>, key: string): number {
  const value = row[key];
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw invalidPayload(action, `${key} nao e contagem valida`);
  }
  return parsed;
}

function optionalText(
  action: string,
  row: Record<string, unknown>,
  key: string,
): string | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw invalidPayload(action, `${key} nao e texto`);
  }
  return value;
}

async function loadProfilesByUserId(userIds: string[]): Promise<Map<string, AdminProfileSummary>> {
  if (userIds.length === 0) {
    return new Map();
  }

  const profiles = await profileService.getAccessibleProfilesByUserIds(userIds);
  return new Map(
    profiles.map((profile) => [
      profile.user_id,
      {
        user_id: profile.user_id,
        name: profile.name ?? null,
        display_name: profile.display_name ?? null,
        username: profile.username ?? null,
        profile_type: profile.profile_type ?? null,
      },
    ]),
  );
}

const STATS_PAGE_SIZE = 1000;

class AdminNotificationsService {
  private readonly TABLE = "notifications";

  async getStats(): Promise<AdminNotificationStats> {
    try {
      const stats: AdminNotificationStats = {
        total: 0,
        unread: 0,
        read: 0,
        deleted: 0,
        highPriority: 0,
        urgentPriority: 0,
        last24h: 0,
        last7d: 0,
        uniqueUsers: 0,
        byType: {},
        byPriority: {
          low: 0,
          medium: 0,
          high: 0,
          urgent: 0,
        },
      };
      const userIds = new Set<string>();
      const now = Date.now();
      const oneDayAgo = now - 24 * 60 * 60 * 1000;
      const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

      // Sem paginacao o PostgREST corta em 1000 linhas e as stats
      // subcontavam em silencio. Pagina ordenada por id (estavel).
      for (let from = 0; ; from += STATS_PAGE_SIZE) {
        const { data, error } = await supabase
          .from(this.TABLE)
          .select("id, user_id, type, priority, read, deleted_at, created_at")
          .order("id", { ascending: true })
          .range(from, from + STATS_PAGE_SIZE - 1);

        if (error) throw error;
        if (!Array.isArray(data)) {
          throw invalidPayload("getStats", "esperado array de linhas");
        }

        for (const rawItem of data as NotificationRawRow[]) {
          const item = normalizeNotification(rawItem);
          stats.total += 1;
          stats.byType[item.type] = (stats.byType[item.type] || 0) + 1;
          stats.byPriority[item.priority] += 1;

          if (item.read) {
            stats.read += 1;
          } else {
            stats.unread += 1;
          }

          if (item.deleted_at) {
            stats.deleted += 1;
          }

          if (item.priority === "high") {
            stats.highPriority += 1;
          }
          if (item.priority === "urgent") {
            stats.urgentPriority += 1;
          }

          const createdAt = Date.parse(item.created_at);
          if (!Number.isNaN(createdAt)) {
            if (createdAt >= oneDayAgo) stats.last24h += 1;
            if (createdAt >= sevenDaysAgo) stats.last7d += 1;
          }

          if (item.user_id) {
            userIds.add(item.user_id);
          }
        }

        if (data.length < STATS_PAGE_SIZE) break;
      }

      stats.uniqueUsers = userIds.size;
      return stats;
    } catch (error) {
      logger.error("AdminNotificationsService.getStats", error);
      throw error;
    }
  }

  async getSettingsStats(): Promise<AdminNotificationSettingsStats> {
    try {
      const data = await invokeAdminNotificationsRpc<unknown>("getSettingsStats");
      const row = requireStatsRow("getSettingsStats", data);

      return {
        totalUsersWithSettings: requireCount("getSettingsStats", row, "total_users_with_settings"),
        emailEnabled: requireCount("getSettingsStats", row, "email_enabled"),
        pushEnabled: requireCount("getSettingsStats", row, "push_enabled"),
        weeklyDigestEnabled: requireCount("getSettingsStats", row, "weekly_digest_enabled"),
        newMessagesEnabled: requireCount("getSettingsStats", row, "new_messages_enabled"),
        communityUpdatesEnabled: requireCount("getSettingsStats", row, "community_updates_enabled"),
        businessUpdatesEnabled: requireCount("getSettingsStats", row, "business_updates_enabled"),
      };
    } catch (error) {
      logger.error("AdminNotificationsService.getSettingsStats", error);
      throw error;
    }
  }

  async getSettingsUserIds(userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) {
      return new Set();
    }

    try {
      const data = await invokeAdminNotificationsRpc<unknown>(
        "getSettingsUserIds",
        { userIds },
      );
      const rows = requireRows("getSettingsUserIds", data);

      return new Set(
        rows.map((row) => {
          const userId = row.user_id;
          if (typeof userId !== "string" || userId === "") {
            throw invalidPayload("getSettingsUserIds", "user_id ausente");
          }
          return userId;
        }),
      );
    } catch (error) {
      logger.error("AdminNotificationsService.getSettingsUserIds", error);
      throw error;
    }
  }

  async getUserSettings(userId: string): Promise<Record<string, unknown> | null> {
    try {
      const data = await invokeAdminNotificationsRpc<unknown>(
        "getUserSettings",
        { userId },
      );
      // Sem settings e estado legitimo: null ou lista vazia.
      if (data === null) return null;
      const row = Array.isArray(data) ? data[0] : data;
      if (row === undefined) return null;
      if (!isRecord(row) || !("settings" in row)) {
        throw invalidPayload("getUserSettings", "settings ausente");
      }
      const settings = row.settings;
      if (settings === null) return null;
      if (!isRecord(settings)) {
        throw invalidPayload("getUserSettings", "settings nao e objeto");
      }
      return settings;
    } catch (error) {
      logger.error("AdminNotificationsService.getUserSettings", error);
      throw error;
    }
  }

  async getNotifications(
    filters: AdminNotificationFilters = {},
  ): Promise<AdminNotificationListResult> {
    try {
      const {
        search,
        type,
        priority,
        read,
        includeDeleted = false,
        page = 1,
        limit = 20,
      } = filters;

      let query = supabase.from(this.TABLE).select("*", { count: "exact" });

      if (!includeDeleted) {
        query = query.is("deleted_at", null);
      }

      if (type) {
        query = query.eq("type", type);
      }

      if (priority) {
        query = query.eq("priority", priority);
      }

      if (read !== undefined) {
        query = query.eq("read", read);
      }

      if (search?.trim()) {
        const searchFilter = buildSafeOrILikeFilter(["title", "message", "type", "user_id"], search);
        if (searchFilter) {
          query = query.or(searchFilter);
        }
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) throw error;
      if (!Array.isArray(data)) {
        throw invalidPayload("getNotifications", "esperado array de linhas");
      }
      if (typeof count !== "number" || !Number.isFinite(count) || count < 0) {
        throw invalidPayload("getNotifications", "count ausente");
      }

      const items = (data as NotificationRawRow[]).map(normalizeNotification);
      const profileMap = await loadProfilesByUserId(
        [...new Set(items.map((item) => item.user_id).filter(Boolean))],
      );

      return {
        data: items.map((item) => ({
          ...item,
          profile: profileMap.get(item.user_id),
        })),
        total: count,
        page,
        totalPages: count ? Math.max(1, Math.ceil(count / limit)) : 1,
      };
    } catch (error) {
      logger.error("AdminNotificationsService.getNotifications", error);
      throw error;
    }
  }

  async getChannelStats(): Promise<AdminNotificationChannelStats> {
    try {
      const data = await invokeAdminNotificationsRpc<unknown>("getChannelStats");
      const row = requireStatsRow("getChannelStats", data);

      return {
        totalPushSubscriptions: requireCount("getChannelStats", row, "total_push_subscriptions"),
        activePushSubscriptions: requireCount("getChannelStats", row, "active_push_subscriptions"),
        inactivePushSubscriptions: requireCount("getChannelStats", row, "inactive_push_subscriptions"),
        usersWithPushSubscriptions: requireCount("getChannelStats", row, "users_with_push_subscriptions"),
        emailSent24h: requireCount("getChannelStats", row, "email_sent_24h"),
        emailDelivered24h: requireCount("getChannelStats", row, "email_delivered_24h"),
        emailFailed24h: requireCount("getChannelStats", row, "email_failed_24h"),
      };
    } catch (error) {
      logger.error("AdminNotificationsService.getChannelStats", error);
      throw error;
    }
  }

  async getTemplateStats(limit = 10): Promise<AdminNotificationTemplateStat[]> {
    try {
      const data = await invokeAdminNotificationsRpc<unknown>(
        "getTemplateStats",
        { limit },
      );
      const rows = requireRows("getTemplateStats", data);

      return rows.map((row) => {
        const template = optionalText("getTemplateStats", row, "template");
        return {
          template: template || "sem_template",
          total: requireCount("getTemplateStats", row, "total"),
          sent: requireCount("getTemplateStats", row, "sent"),
          delivered: requireCount("getTemplateStats", row, "delivered"),
          failed: requireCount("getTemplateStats", row, "failed"),
          opened: requireCount("getTemplateStats", row, "opened"),
          clicked: requireCount("getTemplateStats", row, "clicked"),
          lastSentAt: optionalText("getTemplateStats", row, "last_sent_at"),
        };
      });
    } catch (error) {
      logger.error("AdminNotificationsService.getTemplateStats", error);
      throw error;
    }
  }

  async getEmailDeliveryAudit(
    filters: AdminEmailDeliveryAuditFilters = {},
  ): Promise<AdminEmailDeliveryAuditResult> {
    try {
      const page = filters.page ?? 1;
      const limit = filters.limit ?? 20;
      const data = await invokeAdminNotificationsRpc<unknown>(
        "getEmailDeliveryAudit",
        {
          page,
          limit,
          template: filters.template || null,
          status: filters.status || null,
          search: filters.search?.trim() || null,
        },
      );
      const rows = requireRows("getEmailDeliveryAudit", data);

      const records = rows.map((row) => {
        if (typeof row.id !== "string" || row.id === "") {
          throw invalidPayload("getEmailDeliveryAudit", "id ausente");
        }
        const rawMetadata = row.metadata;
        if (rawMetadata !== null && rawMetadata !== undefined && !isRecord(rawMetadata)) {
          throw invalidPayload("getEmailDeliveryAudit", "metadata nao e objeto");
        }
        const metadata: Record<string, unknown> | null =
          rawMetadata === null || rawMetadata === undefined
            ? null
            : (rawMetadata as Record<string, unknown>);
        return {
          id: row.id,
          userId: optionalText("getEmailDeliveryAudit", row, "user_id"),
          email: optionalText("getEmailDeliveryAudit", row, "email") ?? "",
          template: optionalText("getEmailDeliveryAudit", row, "template") || "sem_template",
          subject: optionalText("getEmailDeliveryAudit", row, "subject") ?? "",
          status: optionalText("getEmailDeliveryAudit", row, "status") || "unknown",
          providerId: optionalText("getEmailDeliveryAudit", row, "provider_id"),
          errorMessage: optionalText("getEmailDeliveryAudit", row, "error_message"),
          metadata: metadata ?? {},
          createdAt: optionalText("getEmailDeliveryAudit", row, "created_at") ?? "",
        };
      });
      const total =
        rows.length === 0
          ? 0
          : requireCount("getEmailDeliveryAudit", rows[0], "total_count");

      return {
        data: records,
        total,
        page,
        totalPages: total > 0 ? Math.max(1, Math.ceil(total / limit)) : 1,
      };
    } catch (error) {
      logger.error("AdminNotificationsService.getEmailDeliveryAudit", error);
      throw error;
    }
  }
}

export const adminNotificationsService = new AdminNotificationsService();
