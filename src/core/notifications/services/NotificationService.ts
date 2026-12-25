import { logger } from "@/shared/utils/logger";
import { supabase, type Tables } from "@/integrations/supabase";
import { SessionService } from "@/core/session/services/SessionService";
import { realtimeService } from "@/core/realtime";
import type { Notification, NotificationFilters } from "../types";
import { normalizeNotification } from "../utils/normalizeNotification";
import { normalizeNotificationListLimit } from "../utils/notificationListLimit";
import { isValidUUID } from "@/shared/utils/validation";

export type { Notification, NotificationFilters } from "../types";

export interface NotificationRealtimeChange {
  eventType: "INSERT" | "UPDATE";
  notification: Notification;
}

type NotificationRow = Tables<"notifications">;

function normalizeNotificationRow(row: NotificationRow): Notification {
  return normalizeNotification(row as unknown as Record<string, unknown>);
}

const sameUuid = (a: unknown, b: string): boolean =>
  typeof a === "string" && a.toLowerCase() === b.toLowerCase();

// Contagem ausente/inválida não é zero: zero só quando o servidor confirma.
// Fingir zero apaga o badge de não lidas (erro = vazio).
function requireNotificationCount(count: number | null, label: string): number {
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
    throw new Error(`Resposta inválida: contagem de notificações inválida (${label})`);
  }
  return count;
}

export class NotificationService {
  static async getUserNotifications(filters: NotificationFilters = {}): Promise<Notification[]> {
    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("User not authenticated");
    }

    const limit = normalizeNotificationListLimit(filters.limit);
    let query = supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);

    if (filters.read !== undefined) {
      query = query.eq("read", filters.read);
    }

    if (filters.category) {
      query = query.eq("category", filters.category);
    }

    if (filters.type) {
      query = Array.isArray(filters.type)
        ? query.in("type", filters.type)
        : query.eq("type", filters.type);
    }

    if (filters.priority) {
      query = Array.isArray(filters.priority)
        ? query.in("priority", filters.priority)
        : query.eq("priority", filters.priority);
    }

    if (filters.cursor) {
      const before = new Date(filters.cursor.createdAt);
      if (Number.isNaN(before.getTime()) || !isValidUUID(filters.cursor.id)) {
        throw new Error("Invalid notification cursor");
      }
      const createdAt = before.toISOString();
      query = query.or(
        `created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${filters.cursor.id})`,
      );
    }

    const { data, error } = await query;

    if (error) {
      logger.error("Error fetching notifications:", error);
      throw error;
    }

    // Payload nulo nao e caixa vazia: select legitimo devolve [];
    // null sem erro e resposta invalida e sobe como erro (onda 292B).
    if (!data) {
      const invalid = new Error("Resposta inválida ao carregar notificações");
      logger.error("Error fetching notifications:", invalid);
      throw invalid;
    }
    // Amarra de dono (onda 312B): linha de outra conta, apagada ou sem id
    // válido não entra na caixa ativa; divergência é erro, não dado.
    if (
      !data.every(
        (row) =>
          sameUuid(row.user_id, user.id) &&
          row.deleted_at === null &&
          isValidUUID(row.id),
      )
    ) {
      logger.error("Notification list owner binding mismatch");
      throw new Error("Resposta inválida ao carregar notificações.");
    }
    return data.map(normalizeNotificationRow);
  }

  static async markAsRead(notificationId: string): Promise<void> {
    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("User not authenticated");
    }

    const { data, error } = await supabase
      .from("notifications")
      .update({
        read: true,
        is_read: true,
        read_at: new Date().toISOString(),
      })
      .eq("id", notificationId)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .eq("read", false)
      .select("id");

    if (error) {
      logger.error("Error marking notification as read:", error);
      throw error;
    }
    if (data && data.length > 0) return;

    // 0 linhas e ambiguo: ja lida (idempotente) ou inexistente/de outro
    // usuario/apagada (RLS filtra sem erro). Sem a sonda, o segundo caso
    // virava sucesso falso e o badge caia sem nada mudar no servidor.
    const { data: existing, error: probeError } = await supabase
      .from("notifications")
      .select("id")
      .eq("id", notificationId)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .limit(1);

    if (probeError) {
      logger.error("Error checking notification existence:", probeError);
      throw probeError;
    }
    if (!existing || existing.length === 0) {
      throw new Error("Notificação não encontrada ou sem permissão");
    }
  }

  static async markAllAsRead(): Promise<number> {
    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("User not authenticated");
    }

    const { data, error } = await supabase.rpc(
      "mark_current_user_notifications_as_read",
    );

    if (error) {
      logger.error("Error marking all notifications as read:", error);
      throw error;
    }

    // RPC sem contagem nao e "0 marcadas": o hook zera o badge com base
    // neste retorno, entao null/invalido tem de ser erro, nao sucesso.
    if (typeof data !== "number" || !Number.isInteger(data) || data < 0) {
      throw new Error("Resposta inválida (ack inválido) ao marcar notificações como lidas");
    }
    return data;
  }

  static async deleteNotification(notificationId: string): Promise<void> {
    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("User not authenticated");
    }

    const { data, error } = await supabase
      .from("notifications")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", notificationId)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .select("id");

    if (error) {
      logger.error("Error deleting notification:", error);
      throw error;
    }
    if (!data || data.length === 0) {
      throw new Error("Notificação não encontrada ou sem permissão");
    }
  }

  static async getUnreadCount(): Promise<number> {
    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("User not authenticated");
    }

    const { count, error } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .eq("read", false);

    if (error) {
      logger.error("Error getting unread count:", error);
      throw error;
    }
    // Erro/ausencia de contagem nao e "nenhuma nao lida": devolver 0
    // apagaria o badge fingindo caixa vazia.
    return requireNotificationCount(count, "unread");
  }

  static async getStats(userId: string): Promise<{ total: number; unread: number }> {
    try {
      const user = await SessionService.getCurrentUser();
      if (!user) {
        // Sessao ausente nao e "caixa vazia": devolver 0/0 zeraria o badge
        // fingindo que nao ha notificacoes.
        throw new Error("User not authenticated");
      }
      // Dono amarrado (sem caixa): stats de outra conta não viram zeros.
      if (user.id.toLowerCase() !== userId.toLowerCase()) {
        throw new Error("User not authenticated for requested notification stats");
      }

      const [totalResult, unreadResult] = await Promise.all([
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("deleted_at", null),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("deleted_at", null)
          .eq("read", false),
      ]);

      if (totalResult.error) throw totalResult.error;
      if (unreadResult.error) throw unreadResult.error;

      const total = requireNotificationCount(totalResult.count, "total");
      const unread = requireNotificationCount(unreadResult.count, "unread");
      if (unread > total) {
        throw new Error("Resposta inválida: contagem de notificações inválida (unread > total)");
      }

      return { total, unread };
    } catch (error) {
      logger.error("Error getting notification stats:", error);
      throw error;
    }
  }

  static subscribeToNotifications(
    userId: string,
    callback: (change: NotificationRealtimeChange) => void,
  ) {
    const subscription = realtimeService.subscribe("notifications.user", {
      filterValues: { userId },
      onEvent: ({ eventType, row }) => {
        if (eventType !== "INSERT" && eventType !== "UPDATE") return;
        // Amarra de dono na fronteira (onda 341B): o filtro do canal não é
        // prova — evento de outra conta, sem dono ou com id inválido é
        // ignorado, nunca entra na caixa/toast/contador do assinante.
        if (!isValidUUID(userId) || !row || typeof row !== "object") return;
        const record = row as Record<string, unknown>;
        if (
          !isValidUUID(record.id) ||
          !isValidUUID(record.user_id) ||
          record.user_id.toLowerCase() !== userId.toLowerCase()
        ) {
          return;
        }
        callback({
          eventType,
          notification: normalizeNotificationRow(row as NotificationRow),
        });
      },
    });

    return subscription.unsubscribe;
  }

  async fetchNotifications(filters?: NotificationFilters): Promise<Notification[]> {
    return NotificationService.getUserNotifications(filters);
  }

  createRealtimeChannel(userId: string, callback: (change: NotificationRealtimeChange) => void) {
    return NotificationService.subscribeToNotifications(userId, callback);
  }

  async markAsRead(notificationId: string): Promise<void> {
    return NotificationService.markAsRead(notificationId);
  }

  async markAllAsRead(): Promise<number> {
    return NotificationService.markAllAsRead();
  }

  async getUnreadCount(): Promise<number> {
    return NotificationService.getUnreadCount();
  }

  async getStats(userId: string): Promise<{ total: number; unread: number }> {
    return NotificationService.getStats(userId);
  }

  async deleteNotification(notificationId: string): Promise<void> {
    return NotificationService.deleteNotification(notificationId);
  }
}

export const notificationService = new NotificationService();
