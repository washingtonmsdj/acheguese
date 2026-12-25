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
import {
  normalizeNotificationListLimit,
  NOTIFICATION_LIST_LIMIT_MAX,
} from "./utils/notificationListLimit";

interface UseUnifiedNotificationsOptions {
  filters?: NotificationFilters;
  enableRealtime?: boolean;
  enableToast?: boolean;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

type RealtimeChannelLike = (() => void) | { unsubscribe?: () => void };
type NotificationPriorityKey = NonNullable<Notification["priority"]>;
// Só contadores com fonte no servidor (getStats): recorte por tipo/prioridade
// nunca foi semeado pela SSOT e só era incrementado/decrementado localmente —
// número fabricado que não fecha com o total. Sem fonte, não se publica.
type NotificationStatsState = {
  total: number;
  unread: number;
};

function createEmptyNotificationStats(): NotificationStatsState {
  return {
    total: 0,
    unread: 0,
  };
}

function getNotificationPriority(notification: Notification): NotificationPriorityKey {
  return notification.priority ?? "medium";
}

/**
 * Insere evento realtime na ordem canônica da lista (a mesma do serviço:
 * `created_at` desc, `id` desc) antes de aplicar o limite da página.
 * INSERT atrasado/replay e UPDATE de notificação fora da página não podem
 * saltar para o topo nem expulsar uma notificação mais nova no corte.
 */
function insertNotificationInOrder(
  current: Notification[],
  notification: Notification,
  limit: number,
): Notification[] {
  if (current.some((item) => item.id === notification.id)) return current;
  const timestamp = (item: Notification) => {
    const parsed = Date.parse(item.created_at);
    return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
  };
  // Janela cheia (primeira página no limite ou páginas anteriores já
  // carregadas): evento abaixo do item mais antigo carregado pertence a
  // uma página ainda não buscada — não entra nem expulsa ninguém. Evento
  // dentro/acima da janela estende a lista sem descartar o já carregado.
  const oldestLoaded = current[current.length - 1];
  if (
    current.length >= limit &&
    oldestLoaded &&
    timestamp(notification) < timestamp(oldestLoaded)
  ) {
    return current;
  }
  return [...current, notification].sort((a, b) => {
    const byTime = timestamp(b) - timestamp(a);
    if (byTime !== 0) return byTime;
    return b.id.localeCompare(a.id);
  });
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
  // Dono do estado publicado (lista/stats/erro): na troca de conta o
  // primeiro render da conta nova não pode exibir a caixa da anterior,
  // nem mantê-la sob o erro se o fetch da nova falhar (onda 317B).
  const [stateUserId, setStateUserId] = useState<string | undefined>(
    user?.id,
  );
  const stateUserIdRef = useRef(stateUserId);
  const adoptStateUser = useCallback((stateOwnerUserId: string | undefined) => {
    stateUserIdRef.current = stateOwnerUserId;
    setStateUserId(stateOwnerUserId);
  }, []);
  // Erro dos contadores é separado do erro da lista: stats indisponível
  // não apaga a caixa carregada, e lista indisponível não descarta
  // contadores bons (onda 349B).
  const [statsError, setStatsError] = useState<string | null>(null);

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
  // Sequência de mudanças realtime aplicadas: um fetch cujo snapshot foi
  // tirado antes de uma delas está obsoleto e não pode publicar por cima.
  const realtimeChangeSeqRef = useRef(0);
  const fetchNotificationsRef = useRef<(silent?: boolean) => Promise<void>>(
    async () => undefined,
  );
  const filtersSignature = JSON.stringify(filters);
  const stableFilters = useMemo(
    () => JSON.parse(filtersSignature) as NotificationFilters,
    [filtersSignature],
  );
  const listLimit = normalizeNotificationListLimit(stableFilters.limit);
  const filtersSignatureRef = useRef(filtersSignature);
  filtersSignatureRef.current = filtersSignature;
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
        adoptStateUser(undefined);
        updateNotifications(() => []);
        seenNotificationIdsRef.current.clear();
        setStats(createEmptyNotificationStats());
        setStatsError(null);
        setLoading(false);
        return;
      }

      if (!silent) setLoading(true);
      setError(null);
      const realtimeSeqAtStart = realtimeChangeSeqRef.current;

      try {
        // Lista e contadores são leituras independentes (349B):
        // cada uma publica o próprio resultado/erro. Sonda de +1 na
        // lista declara truncamento sem inventar total.
        const probeLimit = Math.min(
          listLimit + 1,
          NOTIFICATION_LIST_LIMIT_MAX,
        );
        const [listResult, statsResult] = await Promise.allSettled([
          notificationService.fetchNotifications({
            ...stableFilters,
            limit: probeLimit,
          }),
          notificationService.getStats(requestUserId),
        ]);
        if (
          fetchRequestRef.current !== requestId ||
          activeUserIdRef.current !== requestUserId
        ) {
          return;
        }
        if (realtimeChangeSeqRef.current !== realtimeSeqAtStart) {
          // Evento realtime entrou durante o fetch: snapshot pode ser
          // anterior a ele. Não publica; revalida.
          void fetchNotificationsRef.current(true);
          return;
        }
        const previousStateUserId = stateUserIdRef.current;
        adoptStateUser(requestUserId);
        if (listResult.status === "fulfilled") {
          // A sonda (+1) só prova truncamento: publica no máximo o
          // limite pedido e o cursor fica no último item visível.
          const data = listResult.value.slice(0, listLimit);
          seenNotificationIdsRef.current = new Set(data.map((notification) => notification.id));
          updateNotifications(() => data);
          applyPageCursor(data);
        } else {
          if (previousStateUserId !== requestUserId) {
            updateNotifications(() => []);
            seenNotificationIdsRef.current.clear();
          }
          const message = extractErrorMessage(
            listResult.reason,
            "Erro ao carregar notificacoes",
          );
          setError(message);
          logger.error("Erro ao buscar notificacoes:", listResult.reason);
        }
        if (statsRequestRef.current === statsRequestId) {
          if (statsResult.status === "fulfilled") {
            setStats((prev) => ({ ...prev, ...statsResult.value }));
            setStatsError(null);
          } else {
            // Mantém os últimos contadores confirmados; o erro é
            // declarado à parte, nunca virando zero nem apagando a lista.
            setStatsError(
              extractErrorMessage(
                statsResult.reason,
                "Erro ao carregar contadores de notificacoes",
              ),
            );
            logger.error(
              "Erro ao buscar contadores de notificacoes:",
              statsResult.reason,
            );
          }
        }
      } finally {
        if (fetchRequestRef.current === requestId) setLoading(false);
      }
    },
    [adoptStateUser, applyPageCursor, listLimit, stableFilters, updateNotifications, user?.id],
  );
  fetchNotificationsRef.current = fetchNotifications;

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
        return {
          ...prev,
          total: Math.max(0, prev.total - 1),
          unread: Math.max(0, prev.unread - (!existing.read ? 1 : 0)),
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
            ++realtimeChangeSeqRef.current;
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
                  ? insertNotificationInOrder(
                      current,
                      notification,
                      listLimit,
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
                  setStatsError(null);
                }
              })
              .catch((err: unknown) => {
                if (
                  activeUserIdRef.current === user.id &&
                  statsRequestRef.current === statsRequestId
                ) {
                  setStatsError(
                    extractErrorMessage(
                      err,
                      "Erro ao carregar contadores de notificacoes",
                    ),
                  );
                }
                logger.error("Erro ao atualizar estatisticas de notificacoes:", err);
              });
            return;
          }

          const newNotification = notification;
          if (newNotification.deleted_at) return;
          if (seenNotificationIdsRef.current.has(newNotification.id)) return;
          seenNotificationIdsRef.current.add(newNotification.id);
          ++realtimeChangeSeqRef.current;

          logger.info("Nova notificacao recebida:", {
            id: newNotification.id,
            type: newNotification.type,
          });

          if (notificationMatchesFilters(newNotification, stableFilters)) {
            updateNotifications((current) =>
              insertNotificationInOrder(
                current,
                newNotification,
                listLimit,
              ),
            );
          }

          ++statsRequestRef.current;
          setStats((prev) => ({
            ...prev,
            total: prev.total + 1,
            unread: prev.unread + (newNotification.read ? 0 : 1),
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

  const ownsState = stateUserId === user?.id;
  const visibleNotifications = ownsState ? notifications : [];
  const visibleStats = ownsState ? stats : createEmptyNotificationStats();

  return {
    notifications: visibleNotifications,
    stats: visibleStats,
    unreadCount: visibleStats.unread,
    loading: loading || (Boolean(user?.id) && !ownsState),
    error: ownsState ? error : null,
    hasMore,
    loadingMore,
    loadMoreError,
    loadMore,
    statsError: ownsState ? statsError : null,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refresh: () => fetchNotifications(false),
    getUnreadNotifications: () =>
      visibleNotifications.filter((notification) => !notification.read),
    getNotificationsByType: (type: string) =>
      visibleNotifications.filter((notification) => notification.type === type),
    getHighPriorityNotifications: () =>
      visibleNotifications.filter(
        (notification) =>
          getNotificationPriority(notification) === "high" ||
          getNotificationPriority(notification) === "urgent",
      ),
    markAllAsReadError,
  };
}
