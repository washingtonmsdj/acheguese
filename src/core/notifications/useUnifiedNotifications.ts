/**
 * ============================================
 * UNIFIED NOTIFICATIONS HOOK (SSOT)
 * ============================================
 * Hook canônico para gerenciar notificações em todo o app.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { logger } from "@/shared/utils/logger";
import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { toast } from "sonner";
import {
  notificationService,
  type Notification,
  type NotificationRealtimeChange,
} from "./services/NotificationService";
import type { NotificationCursor, NotificationFilters } from "./types";
import { normalizeNotificationListLimit } from "./utils/notificationListLimit";

interface UseUnifiedNotificationsOptions {
  filters?: NotificationFilters;
  enableRealtime?: boolean;
  enableToast?: boolean;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

type RealtimeChannelLike = (() => void) | { unsubscribe?: () => void };
type NotificationPriorityKey = NonNullable<Notification["priority"]>;
type NotificationStatsState = {
  total: number;
  unread: number;
  by_type: Record<string, number>;
  by_priority: Record<NotificationPriorityKey, number>;
};

function createEmptyNotificationStats(): NotificationStatsState {
  return {
    total: 0,
    unread: 0,
    by_type: {},
    by_priority: { low: 0, medium: 0, high: 0, urgent: 0 },
  };
}

function getNotificationPriority(notification: Notification): NotificationPriorityKey {
  return notification.priority ?? "medium";
}

function notificationMatchesFilters(
  notification: Notification,
  filters: NotificationFilters,
): boolean {
  if (notification.deleted_at) return false;
  if (filters.read !== undefined && notification.read !== filters.read) return false;
  if (filters.category && notification.category !== filters.category) return false;

  if (filters.type) {
    const types = Array.isArray(filters.type) ? filters.type : [filters.type];
    if (!types.includes(notification.type)) return false;
  }

  if (filters.priority) {
    const priorities = Array.isArray(filters.priority)
      ? filters.priority
      : [filters.priority];
    if (!priorities.includes(notification.priority)) return false;
  }

  return true;
}

export function useUnifiedNotifications(
  options: UseUnifiedNotificationsOptions = {},
) {
  const {
    filters = {},
    enableRealtime = true,
    enableToast = true,
    autoRefresh = false,
    refreshInterval = 30000,
  } = options;

  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [stats, setStats] = useState<NotificationStatsState>(
    createEmptyNotificationStats,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Paginação por cursor (created_at,id) — o serviço já aceitava
  // filters.cursor, mas nenhum consumidor conseguia passar da primeira
  // página: a lista truncava em silêncio no limite (50 no NotificationCenter)
  // e notificações anteriores ficavam inalcançáveis, mesmo com o badge
  // contando mais não lidas do que a lista mostrava.
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannelLike | null>(null);
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);
  const fetchRequestRef = useRef(0);
  const paginationRequestRef = useRef(0);
  const cursorRef = useRef<NotificationCursor | null>(null);
  const hasMoreRef = useRef(false);
  const statsRequestRef = useRef(0);
  const activeUserIdRef = useRef(user?.id);
  const notificationsRef = useRef<Notification[]>([]);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  // Erro próprio do "marcar todas": a falha preserva badge/lista e fica
  // exposta para o consumidor oferecer retry — nunca sucesso falso.
  const [markAllAsReadError, setMarkAllAsReadError] = useState<string | null>(
    null,
  );
  const markAllInFlightRef = useRef<Promise<number | null> | null>(null);
  const filtersSignature = JSON.stringify(filters);
  const stableFilters = useMemo(
    () => JSON.parse(filtersSignature) as NotificationFilters,
    [filtersSignature],
  );
  const listLimit = normalizeNotificationListLimit(stableFilters.limit);
  activeUserIdRef.current = user?.id;

  const updateNotifications = useCallback(
    (updater: (current: Notification[]) => Notification[]) => {
      setNotifications((current) => {
        const next = updater(current);
        notificationsRef.current = next;
        return next;
      });
    },
    [],
  );

  const applyPageCursor = useCallback(
    (page: Notification[]) => {
      const last = page[page.length - 1];
      cursorRef.current = last
        ? { createdAt: last.created_at, id: last.id }
        : null;
      // Página cheia = pode haver anteriores; página curta = fim provado.
      hasMoreRef.current = page.length >= listLimit;
      setHasMore(hasMoreRef.current);
    },
    [listLimit],
  );

  const fetchNotifications = useCallback(
    async (silent = false) => {
      const requestId = ++fetchRequestRef.current;
      // Nova primeira página invalida qualquer loadMore em voo e o cursor.
      ++paginationRequestRef.current;
      cursorRef.current = null;
      hasMoreRef.current = false;
      setHasMore(false);
      setLoadingMore(false);
      setLoadMoreError(null);
      const statsRequestId = ++statsRequestRef.current;
      const requestUserId = user?.id;

      if (!requestUserId) {
        ++statsRequestRef.current;
        updateNotifications(() => []);
        seenNotificationIdsRef.current.clear();
        setStats(createEmptyNotificationStats());
        setLoading(false);
        return;
      }

      if (!silent) setLoading(true);
      setError(null);

      try {
        const [data, statsData] = await Promise.all([
          notificationService.fetchNotifications(stableFilters),
          notificationService.getStats(requestUserId),
        ]);
        if (
          fetchRequestRef.current !== requestId ||
          activeUserIdRef.current !== requestUserId
        ) {
          return;
        }
        seenNotificationIdsRef.current = new Set(data.map((notification) => notification.id));
        updateNotifications(() => data);
        applyPageCursor(data);
        if (statsRequestRef.current === statsRequestId) {
          setStats((prev) => ({ ...prev, ...statsData }));
        }
      } catch (err) {
        if (fetchRequestRef.current !== requestId) return;
        const message =
          extractErrorMessage(err, "Erro ao carregar notificacoes");
        setError(message);
        logger.error("Erro ao buscar notificacoes:", err);
      } finally {
        if (fetchRequestRef.current === requestId) setLoading(false);
      }
    },
    [applyPageCursor, stableFilters, updateNotifications, user?.id],
  );

  const loadMore = useCallback(async (): Promise<boolean> => {
    const requestUserId = user?.id;
    const cursor = cursorRef.current;
    if (!requestUserId || !cursor || !hasMoreRef.current) return false;

    const requestId = ++paginationRequestRef.current;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await notificationService.fetchNotifications({
        ...stableFilters,
        cursor,
      });
      if (
        paginationRequestRef.current !== requestId ||
        activeUserIdRef.current !== requestUserId
      ) {
        return false;
      }
      for (const notification of page) {
        seenNotificationIdsRef.current.add(notification.id);
      }
      // Dedupe por id: realtime pode ter inserido item que também cai
      // nesta página; a ordem do servidor (created_at,id desc) se mantém.
      updateNotifications((current) => {
        const known = new Set(current.map((notification) => notification.id));
        return [
          ...current,
          ...page.filter((notification) => !known.has(notification.id)),
        ];
      });
      applyPageCursor(page);
      return true;
    } catch (err) {
      if (paginationRequestRef.current !== requestId) return false;
      // Erro != fim da lista: preserva itens, cursor e hasMore para
      // repetir a MESMA página; nada é marcado como carregado.
      setLoadMoreError(
        extractErrorMessage(err, "Erro ao carregar notificacoes anteriores"),
      );
      logger.error("Erro ao carregar notificacoes anteriores:", err);
      return false;
    } finally {
      if (paginationRequestRef.current === requestId) setLoadingMore(false);
    }
  }, [applyPageCursor, stableFilters, updateNotifications, user?.id]);

  const markAsRead = useCallback(async (notificationId: string) => {
    const requestUserId = user?.id;
    if (!requestUserId) return false;

    try {
      await notificationService.markAsRead(notificationId);
      if (activeUserIdRef.current !== requestUserId) return true;
      const existing = notificationsRef.current.find(
        (notification) => notification.id === notificationId,
      );
      updateNotifications((current) =>
        current.flatMap((notification) => {
          if (notification.id !== notificationId) return [notification];
          const updatedNotification = {
            ...notification,
            read: true,
            read_at: new Date().toISOString(),
          };
          return notificationMatchesFilters(updatedNotification, stableFilters)
            ? [updatedNotification]
            : [];
        }),
      );
      if (existing && !existing.read) {
        ++statsRequestRef.current;
        setStats((prev) => ({
          ...prev,
          unread: Math.max(0, prev.unread - 1),
        }));
      }
      return true;
    } catch (err) {
      logger.error("Erro ao marcar como lida:", err);
      return false;
    }
  }, [stableFilters, updateNotifications, user?.id]);

  const markAllAsRead = useCallback(async (): Promise<number | null> => {
    const requestUserId = user?.id;
    if (!requestUserId) return null;
    // Clique duplo/consumidor sem disable compartilha o mesmo voo: um só
    // RPC, um só ack reconciliado (sem subtrair o badge duas vezes).
    if (markAllInFlightRef.current) return markAllInFlightRef.current;

    const run = (async (): Promise<number | null> => {
      // Snapshot do que estava carregado ao pedir: notificações que
      // chegarem durante o voo (realtime) não foram alcançadas pelo RPC
      // e não podem ser marcadas como lidas localmente.
      const snapshotUnreadIds = new Set(
        notificationsRef.current
          .filter((notification) => !notification.read)
          .map((notification) => notification.id),
      );
      setMarkAllAsReadError(null);
      try {
        const count = await notificationService.markAllAsRead();
        if (activeUserIdRef.current !== requestUserId) return count;

        // Lista só reconcilia quando o ack cobre todas as não lidas
        // carregadas no snapshot; ack menor não diz QUAIS transicionaram,
        // então nada é fingido como lido (refresh/retry reconcilia).
        if (count >= snapshotUnreadIds.size) {
          updateNotifications((current) =>
            current.flatMap((notification) => {
              if (!snapshotUnreadIds.has(notification.id)) {
                return [notification];
              }
              const updatedNotification = {
                ...notification,
                read: true,
                read_at: new Date().toISOString(),
              };
              return notificationMatchesFilters(
                updatedNotification,
                stableFilters,
              )
                ? [updatedNotification]
                : [];
            }),
          );
        }

        // Badge só anda conforme o ack real: subtrai exatamente o que o
        // servidor confirmou. Ack parcial/zero não zera o contador, e
        // chegadas durante o voo (já somadas via realtime) sobrevivem.
        ++statsRequestRef.current;
        setStats((prev) => ({
          ...prev,
          unread: Math.max(0, prev.unread - count),
        }));

        if (enableToast && count > 0) {
          toast.success(`${count} notificacoes marcadas como lidas`);
        }

        return count;
      } catch (err) {
        // Erro preserva badge e lista intactos; o erro fica exposto e o
        // retorno null sinaliza falha ao consumidor (retry possível).
        if (activeUserIdRef.current === requestUserId) {
          setMarkAllAsReadError(
            extractErrorMessage(
              err,
              "Erro ao marcar todas as notificacoes como lidas",
            ),
          );
        }
        logger.error("Erro ao marcar todas como lidas:", err);
        return null;
      } finally {
        markAllInFlightRef.current = null;
      }
    })();

    markAllInFlightRef.current = run;
    return run;
  }, [enableToast, stableFilters, updateNotifications, user?.id]);

  const deleteNotification = useCallback(async (notificationId: string) => {
    const requestUserId = user?.id;
    if (!requestUserId) return false;

    try {
      await notificationService.deleteNotification(notificationId);
      if (activeUserIdRef.current !== requestUserId) return true;
      const existing = notificationsRef.current.find(
        (notification) => notification.id === notificationId,
      );
      updateNotifications((current) =>
        current.filter((notification) => notification.id !== notificationId),
      );
      ++statsRequestRef.current;
      setStats((prev) => {
        if (!existing) return prev;
        const priority = getNotificationPriority(existing);
        return {
          ...prev,
          total: Math.max(0, prev.total - 1),
          unread: Math.max(0, prev.unread - (!existing.read ? 1 : 0)),
          by_type: {
            ...prev.by_type,
            [existing.type]: Math.max(0, (prev.by_type[existing.type] ?? 0) - 1),
          },
          by_priority: {
            ...prev.by_priority,
            [priority]: Math.max(0, prev.by_priority[priority] - 1),
          },
        };
      });
      return true;
    } catch (err) {
      logger.error("Erro ao deletar notificacao:", err);
      return false;
    }
  }, [updateNotifications, user?.id]);

  useEffect(() => {
    if (!user?.id || !enableRealtime) return;

    try {
      const channel = notificationService.createRealtimeChannel(
        user.id,
        ({ eventType, notification }: NotificationRealtimeChange) => {
          // Evento em voo da conta anterior (troca na mesma aba) ou com
          // user_id alheio nunca entra na lista/badge/toast da conta ativa.
          if (
            activeUserIdRef.current !== user.id ||
            notification.user_id !== user.id
          ) {
            return;
          }
          if (eventType === "UPDATE") {
            const existing = notificationsRef.current.find(
              (current) => current.id === notification.id,
            );
            const matchesFilters = notificationMatchesFilters(
              notification,
              stableFilters,
            );
            updateNotifications((current) => {
              if (!existing) {
                return matchesFilters
                  ? [notification, ...current].slice(
                      0,
                      Math.max(listLimit, current.length + 1),
                    )
                  : current;
              }
              return matchesFilters
                ? current.map((item) =>
                    item.id === notification.id ? notification : item,
                  )
                : current.filter((item) => item.id !== notification.id);
            });

            const statsRequestId = ++statsRequestRef.current;
            void notificationService
              .getStats(user.id)
              .then((statsData) => {
                if (
                  activeUserIdRef.current === user.id &&
                  statsRequestRef.current === statsRequestId
                ) {
                  setStats((current) => ({ ...current, ...statsData }));
                }
              })
              .catch((err: unknown) => {
                logger.error("Erro ao atualizar estatisticas de notificacoes:", err);
              });
            return;
          }

          const newNotification = notification;
          if (newNotification.deleted_at) return;
          if (seenNotificationIdsRef.current.has(newNotification.id)) return;
          seenNotificationIdsRef.current.add(newNotification.id);

          logger.info("Nova notificacao recebida:", {
            id: newNotification.id,
            type: newNotification.type,
          });

          if (notificationMatchesFilters(newNotification, stableFilters)) {
            updateNotifications((current) =>
              [newNotification, ...current].slice(
                0,
                Math.max(listLimit, current.length + 1),
              ),
            );
          }

          ++statsRequestRef.current;
          setStats((prev) => ({
            ...prev,
            total: prev.total + 1,
            unread: prev.unread + (newNotification.read ? 0 : 1),
            by_type: {
              ...prev.by_type,
              [newNotification.type]:
                (prev.by_type[newNotification.type] || 0) + 1,
            },
            by_priority: (() => {
              const priority = getNotificationPriority(newNotification);
              return {
                ...prev.by_priority,
                [priority]: prev.by_priority[priority] + 1,
              };
            })(),
          }));

          if (enableToast) {
            toast(newNotification.title, {
              description: newNotification.message,
              duration: 5000,
            });
          }
        },
      );

      channelRef.current = channel as RealtimeChannelLike;

      return () => {
        if (typeof channelRef.current === "function") {
          channelRef.current();
        } else if (
          channelRef.current &&
          typeof channelRef.current.unsubscribe === "function"
        ) {
          channelRef.current.unsubscribe();
        }
        channelRef.current = null;
      };
    } catch (err) {
      logger.error("Erro ao configurar realtime:", err);
    }
  }, [
    enableRealtime,
    enableToast,
    listLimit,
    stableFilters,
    updateNotifications,
    user?.id,
  ]);

  useEffect(() => {
    if (!autoRefresh || !user?.id) return;

    refreshTimerRef.current = setInterval(() => {
      fetchNotifications(true);
    }, refreshInterval);

    return () => {
      if (refreshTimerRef.current) {
        clearInterval(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [autoRefresh, refreshInterval, fetchNotifications, user?.id]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  return {
    notifications,
    stats,
    unreadCount: stats.unread,
    loading,
    error,
    hasMore,
    loadingMore,
    loadMoreError,
    loadMore,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refresh: () => fetchNotifications(false),
    getUnreadNotifications: () =>
      notifications.filter((notification) => !notification.read),
    getNotificationsByType: (type: string) =>
      notifications.filter((notification) => notification.type === type),
    getHighPriorityNotifications: () =>
      notifications.filter(
        (notification) =>
          getNotificationPriority(notification) === "high" ||
          getNotificationPriority(notification) === "urgent",
      ),
    markAllAsReadError,
  };
}
