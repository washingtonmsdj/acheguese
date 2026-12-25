import { useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useUnifiedNotifications } from "@/core/notifications/useUnifiedNotifications";
import { NotificationItem } from "./NotificationItem";

export function NotificationCenter() {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [pendingNotificationId, setPendingNotificationId] = useState<string | null>(null);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const {
    notifications,
    unreadCount,
    loading,
    error,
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
    setMutationError(null);
    setIsMarkingAll(true);
    try {
      const updatedCount = await markAllAsRead();
      if (updatedCount === null) {
        setMutationError(
          "Não foi possível marcar todas as notificações como lidas. Tente novamente.",
        );
      }
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleMarkAsRead = async (notificationId: string) => {
    setMutationError(null);
    setPendingNotificationId(notificationId);
    try {
      const marked = await markAsRead(notificationId);
      if (!marked) {
        setMutationError(
          "Não foi possível marcar a notificação como lida. Tente novamente.",
        );
      }
    } finally {
      setPendingNotificationId(null);
    }
  };

  const handleDelete = async (notificationId: string) => {
    setMutationError(null);
    setPendingNotificationId(notificationId);
    try {
      const deleted = await deleteNotification(notificationId);
      if (!deleted) {
        setMutationError(
          "Não foi possível remover a notificação. Tente novamente.",
        );
      }
    } finally {
      setPendingNotificationId(null);
    }
  };

  const hasUnread = (unreadCount || 0) > 0;

  return (
    <div className="mt-5">
      <div className="flex items-center gap-2" role="group" aria-label="Filtrar notificações">
        {(
          [
            ["all", "Todas"],
            ["unread", hasUnread ? `Não lidas (${unreadCount})` : "Não lidas"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => {
              setMutationError(null);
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
        <ul className="m-0 mt-3 list-none divide-y divide-territory-border p-0">
          {notifications.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              isPending={pendingNotificationId === notification.id}
              onDelete={handleDelete}
              onMarkAsRead={handleMarkAsRead}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
