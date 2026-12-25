import { useRef, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { useUnifiedNotifications } from "@/core/notifications/useUnifiedNotifications";
import { NotificationItem } from "./NotificationItem";

interface MutationState {
  ownerUserId: string | null;
  // Contagem por id: ações concorrentes em itens distintos (ou repetidas
  // no mesmo item) não reabilitam botões ainda em voo ao concluir.
  pendingNotificationCounts: ReadonlyMap<string, number>;
  isMarkingAll: boolean;
  mutationError: string | null;
  markAllNotice: string | null;
}

const emptyMutationState = (ownerUserId: string | null): MutationState => ({
  ownerUserId,
  pendingNotificationCounts: new Map(),
  isMarkingAll: false,
  mutationError: null,
  markAllNotice: null,
});

export function NotificationCenter() {
  const { user } = useAuth();
  const ownerUserId = user?.id ?? null;
  const [filter, setFilter] = useState<"all" | "unread">("all");
  // Estado de mutação amarrado ao dono (325B): pendente/erro de uma conta
  // nunca aparece na caixa da conta seguinte na mesma aba.
  const [mutationState, setMutationState] = useState<MutationState>(() =>
    emptyMutationState(null),
  );
  const activeOwnerRef = useRef(ownerUserId);
  activeOwnerRef.current = ownerUserId;
  const {
    pendingNotificationCounts,
    isMarkingAll,
    mutationError,
    markAllNotice,
  } =
    mutationState.ownerUserId === ownerUserId
      ? mutationState
      : emptyMutationState(ownerUserId);
  // Conclusão de ação da conta anterior é descartada, não aplicada à nova.
  const applyMutation = (
    actionOwnerUserId: string | null,
    patch:
      | Partial<Omit<MutationState, "ownerUserId">>
      | ((
          current: MutationState,
        ) => Partial<Omit<MutationState, "ownerUserId">>),
  ) => {
    if (actionOwnerUserId !== activeOwnerRef.current) return;
    setMutationState((current) => {
      const base =
        current.ownerUserId === actionOwnerUserId
          ? current
          : emptyMutationState(actionOwnerUserId);
      return {
        ...base,
        ...(typeof patch === "function" ? patch(base) : patch),
      };
    });
  };
  const beginPending = (actionOwnerUserId: string | null, notificationId: string) =>
    applyMutation(actionOwnerUserId, (current) => {
      const next = new Map(current.pendingNotificationCounts);
      next.set(notificationId, (next.get(notificationId) ?? 0) + 1);
      return { pendingNotificationCounts: next };
    });
  const endPending = (actionOwnerUserId: string | null, notificationId: string) =>
    applyMutation(actionOwnerUserId, (current) => {
      const next = new Map(current.pendingNotificationCounts);
      const remaining = (next.get(notificationId) ?? 0) - 1;
      if (remaining > 0) next.set(notificationId, remaining);
      else next.delete(notificationId);
      return { pendingNotificationCounts: next };
    });
  const {
    notifications,
    unreadCount,
    loading,
    error,
    hasMore,
    loadingMore,
    loadMoreError,
    loadMore,
    statsError,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refresh,
  } = useUnifiedNotifications({
    filters: {
      read: filter === "unread" ? false : undefined,
      limit: 50,
    },
    enableToast: false,
  });

  const handleMarkAllAsRead = async () => {
    const actionOwnerUserId = ownerUserId;
    applyMutation(actionOwnerUserId, {
      mutationError: null,
      markAllNotice: null,
      isMarkingAll: true,
    });
    const unreadBefore = unreadCount;
    try {
      const updatedCount = await markAllAsRead();
      if (updatedCount === null) {
        // Falha: badge/lista preservados pelo hook; botão continua
        // visível como retry.
        applyMutation(actionOwnerUserId, {
          mutationError:
            "Não foi possível marcar todas as notificações como lidas. Tente novamente.",
        });
      } else if (updatedCount < unreadBefore) {
        // Ack parcial: o servidor confirmou menos do que o contador
        // mostrava. O badge já foi atualizado só pelo confirmado e o
        // restante continua não lido — sem fingir que zerou.
        applyMutation(actionOwnerUserId, {
          markAllNotice:
            updatedCount === 0
              ? "O servidor não confirmou nenhuma notificação como lida. O contador foi mantido — tente novamente."
              : `O servidor confirmou ${updatedCount} notificação(ões) como lida(s); ainda há não lidas no contador. Tente novamente para reconciliar.`,
        });
      }
    } finally {
      applyMutation(actionOwnerUserId, { isMarkingAll: false });
    }
  };

  const handleMarkAsRead = async (notificationId: string) => {
    const actionOwnerUserId = ownerUserId;
    applyMutation(actionOwnerUserId, { mutationError: null });
    beginPending(actionOwnerUserId, notificationId);
    try {
      const marked = await markAsRead(notificationId);
      if (!marked) {
        applyMutation(actionOwnerUserId, {
          mutationError:
            "Não foi possível marcar a notificação como lida. Tente novamente.",
        });
      }
    } finally {
      endPending(actionOwnerUserId, notificationId);
    }
  };

  const handleDelete = async (notificationId: string) => {
    const actionOwnerUserId = ownerUserId;
    applyMutation(actionOwnerUserId, { mutationError: null });
    beginPending(actionOwnerUserId, notificationId);
    try {
      const deleted = await deleteNotification(notificationId);
      if (!deleted) {
        applyMutation(actionOwnerUserId, {
          mutationError:
            "Não foi possível remover a notificação. Tente novamente.",
        });
      }
    } finally {
      endPending(actionOwnerUserId, notificationId);
    }
  };

  // Sem contadores confirmados, o que está visível na caixa ainda
  // autoriza "marcar todas"; o número só aparece confirmado.
  const hasUnread =
    (unreadCount || 0) > 0 ||
    notifications.some((notification) => !notification.read);

  return (
    <div className="mt-5">
      <div className="flex items-center gap-2" role="group" aria-label="Filtrar notificações">
        {(
          [
            ["all", "Todas"],
            ["unread", hasUnread && !statsError ? `Não lidas (${unreadCount})` : "Não lidas"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => {
              applyMutation(ownerUserId, { mutationError: null });
              setFilter(value);
            }}
            className="rounded-full border border-territory-border px-4 font-medium text-territory-muted-strong aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-territory-brand"
          >
            {label}
          </button>
        ))}
        {hasUnread && !error ? (
          <button
            type="button"
            onClick={handleMarkAllAsRead}
            disabled={isMarkingAll}
            className="ml-auto px-1 text-[0.9375rem] font-semibold text-territory-brand disabled:opacity-60"
          >
            {isMarkingAll ? "Marcando…" : "Ler todas"}
          </button>
        ) : null}
      </div>

      {mutationError ? (
        <p
          className="mb-0 mt-4 rounded-xl bg-territory-error/10 px-4 py-3 text-territory-error"
          role="alert"
        >
          {mutationError}
        </p>
      ) : null}
      {statsError ? (
        <p className="mb-0 mt-4 rounded-xl bg-territory-error/10 px-4 py-3 text-territory-error" role="alert">
          Não deu para contar as não lidas. Os avisos abaixo continuam valendo.{" "}
          <button
            type="button"
            onClick={() => void refresh()}
            className="font-semibold underline underline-offset-4"
          >
            Tentar novamente
          </button>
        </p>
      ) : null}
      {markAllNotice ? (
        <p className="mb-0 mt-4 rounded-xl bg-territory-raised px-4 py-3" role="status">
          {markAllNotice}
        </p>
      ) : null}

      {loading ? (
        <ul className="m-0 mt-3 list-none p-0" aria-busy="true" aria-label="Carregando notificações">
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex gap-3 py-4">
              <span className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-territory-raised motion-reduce:animate-none" />
              <span className="h-10 flex-1 animate-pulse rounded-xl bg-territory-raised motion-reduce:animate-none" />
            </li>
          ))}
        </ul>
      ) : error ? (
        <div className="py-10 text-center" role="alert">
          <h2 className="mb-0 mt-0 text-lg font-semibold">
            Não foi possível carregar suas notificações
          </h2>
          <p className="mx-auto mb-0 mt-1 max-w-sm text-territory-muted-strong">
            Pode haver avisos que você ainda não viu. Confira a internet e tente
            de novo.
          </p>
          <Button
            type="button"
            className="mt-5 min-h-12 rounded-full px-6"
            onClick={() => void refresh()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : !notifications || notifications.length === 0 ? (
        <div className="py-14 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent text-territory-brand">
            <Bell className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mb-0 mt-4 font-semibold">
            {filter === "unread" ? "Você leu tudo" : "Nenhum aviso por enquanto"}
          </p>
          <p className="mx-auto mb-0 mt-1 max-w-xs text-territory-muted-strong">
            Mensagens e novidades das suas empresas aparecem aqui.
          </p>
        </div>
      ) : (
        <>
        <ul className="m-0 mt-3 list-none divide-y divide-territory-border p-0">
          {notifications.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              isPending={pendingNotificationCounts.has(notification.id)}
              onDelete={handleDelete}
              onMarkAsRead={handleMarkAsRead}
            />
          ))}
        </ul>
        {loadMoreError ? (
          <p className="mb-0 mt-4 rounded-xl bg-territory-error/10 px-4 py-3 text-territory-error" role="alert">
            Não foi possível carregar as notificações anteriores.
          </p>
        ) : null}
        {hasMore ? (
          <Button
            type="button"
            variant="outline"
            className="mt-4 min-h-12 w-full rounded-full"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore
              ? "Carregando…"
              : loadMoreError
                ? "Tentar novamente"
                : "Ver anteriores"}
          </Button>
        ) : null}
        </>
      )}
    </div>
  );
}
