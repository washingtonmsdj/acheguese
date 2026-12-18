import { useState } from "react";
import { AlertCircle, Bell, CheckCheck, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import { useUnifiedNotifications } from "@/core/notifications/useUnifiedNotifications";
import { NotificationItem } from "./NotificationItem";

export function NotificationCenter() {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  // Contagem por id: ações concorrentes em itens distintos (ou repetidas no
  // mesmo item) não podem reabilitar botões ainda em voo ao concluir.
  const [pendingNotificationCounts, setPendingNotificationCounts] = useState<
    ReadonlyMap<string, number>
  >(new Map());
  const beginPending = (notificationId: string) =>
    setPendingNotificationCounts((current) => {
      const next = new Map(current);
      next.set(notificationId, (next.get(notificationId) ?? 0) + 1);
      return next;
    });
  const endPending = (notificationId: string) =>
    setPendingNotificationCounts((current) => {
      const next = new Map(current);
      const remaining = (next.get(notificationId) ?? 0) - 1;
      if (remaining > 0) next.set(notificationId, remaining);
      else next.delete(notificationId);
      return next;
    });
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [markAllNotice, setMarkAllNotice] = useState<string | null>(null);
  const {
    notifications,
    unreadCount,
    loading,
    error,
    hasMore,
    loadingMore,
    loadMoreError,
    loadMore,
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
    setMarkAllNotice(null);
    setIsMarkingAll(true);
    const unreadBefore = unreadCount;
    try {
      const updatedCount = await markAllAsRead();
      if (updatedCount === null) {
        // Falha: badge/lista preservados pelo hook; botão continua
        // visível como retry.
        setMutationError(
          "Não foi possível marcar todas as notificações como lidas. Tente novamente.",
        );
      } else if (updatedCount < unreadBefore) {
        // Ack parcial: o servidor confirmou menos do que o contador
        // mostrava. O badge já foi atualizado só pelo confirmado e o
        // restante continua não lido — sem fingir que zerou.
        setMarkAllNotice(
          updatedCount === 0
            ? "O servidor não confirmou nenhuma notificação como lida. O contador foi mantido — tente novamente."
            : `O servidor confirmou ${updatedCount} notificação(ões) como lida(s); ainda há não lidas no contador. Tente novamente para reconciliar.`,
        );
      }
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleMarkAsRead = async (notificationId: string) => {
    setMutationError(null);
    beginPending(notificationId);
    try {
      const marked = await markAsRead(notificationId);
      if (!marked) {
        setMutationError(
          "Não foi possível marcar a notificação como lida. Tente novamente.",
        );
      }
    } finally {
      endPending(notificationId);
    }
  };

  const handleDelete = async (notificationId: string) => {
    setMutationError(null);
    beginPending(notificationId);
    try {
      const deleted = await deleteNotification(notificationId);
      if (!deleted) {
        setMutationError(
          "Não foi possível remover a notificação. Tente novamente.",
        );
      }
    } finally {
      endPending(notificationId);
    }
  };

  if (loading) {
    return (
      <Card
        className="border-territory-border bg-territory-surface text-territory-ink shadow-sm"
        aria-busy="true"
      >
        <CardContent className="flex items-center justify-center py-12">
          <Loader2
            className="h-8 w-8 animate-spin text-territory-muted"
            aria-hidden="true"
          />
          <span className="sr-only">Carregando notificações</span>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-territory-border bg-territory-surface text-territory-ink shadow-sm">
        <CardContent
          className="flex flex-col items-center gap-4 px-5 py-10 text-center sm:px-8"
          role="alert"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="max-w-md">
            <h2 className="text-lg font-semibold text-territory-ink">
              Não foi possível carregar suas notificações
            </h2>
            <p className="mt-1 text-sm text-territory-muted">
              Verifique sua conexão e tente novamente. Sua caixa de entrada não foi tratada como vazia.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="w-full border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised sm:w-auto"
            onClick={() => void refresh()}
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  const hasUnread = (unreadCount || 0) > 0;

  return (
    <Card className="border-territory-border bg-territory-surface text-territory-ink shadow-sm">
      <CardHeader>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Bell className="h-5 w-5 text-territory-brand" />
              Notificações
              {hasUnread && (
                <span className="rounded-full bg-territory-sun px-2 py-0.5 text-xs text-territory-ink">
                  {unreadCount}
                </span>
              )}
            </CardTitle>
            <CardDescription className="text-territory-muted">
              Suas notificações e atualizações
            </CardDescription>
          </div>
          {hasUnread && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised sm:w-auto"
              onClick={handleMarkAllAsRead}
              disabled={isMarkingAll}
            >
              {isMarkingAll ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Marcando...
                </>
              ) : (
                <>
                  <CheckCheck className="mr-2 h-4 w-4" aria-hidden="true" />
                  Marcar todas como lidas
                </>
              )}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {markAllNotice ? (
          <div
            className="mb-4 flex items-start gap-2 rounded-xl border border-territory-border bg-territory-raised px-3 py-2.5 text-sm text-territory-ink"
            role="status"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{markAllNotice}</p>
          </div>
        ) : null}
        {mutationError ? (
          <div
            className="mb-4 flex items-start gap-2 rounded-xl border border-territory-error/30 bg-territory-error/10 px-3 py-2.5 text-sm text-territory-error"
            role="alert"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{mutationError}</p>
          </div>
        ) : null}

        <Tabs
          value={filter}
          onValueChange={(value) => {
            setMutationError(null);
            setFilter(value as "all" | "unread");
          }}
        >
          <TabsList className="grid w-full grid-cols-2 bg-territory-raised text-territory-muted">
            <TabsTrigger
              value="all"
              className="data-[state=active]:bg-territory-surface data-[state=active]:text-territory-ink"
            >
              Todas
            </TabsTrigger>
            <TabsTrigger
              value="unread"
              className="data-[state=active]:bg-territory-surface data-[state=active]:text-territory-ink"
            >
              Não lidas {hasUnread && `(${unreadCount})`}
            </TabsTrigger>
          </TabsList>

          <TabsContent value={filter} className="mt-4">
            {!notifications || notifications.length === 0 ? (
              <div className="py-12 text-center">
                <Bell className="mx-auto mb-4 h-12 w-12 text-territory-muted" />
                <p className="text-territory-muted">
                  {filter === "unread"
                    ? "Nenhuma notificação não lida"
                    : "Nenhuma notificação"}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {notifications.map((notification) => (
                  <NotificationItem
                    key={notification.id}
                    notification={notification}
                    isPending={pendingNotificationCounts.has(notification.id)}
                    onDelete={handleDelete}
                    onMarkAsRead={handleMarkAsRead}
                  />
                ))}
              </div>
            )}
            {loadMoreError ? (
              <div
                className="mt-4 flex items-start gap-2 rounded-xl border border-territory-error/30 bg-territory-error/10 px-3 py-2.5 text-sm text-territory-error"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  Não foi possível carregar as notificações anteriores. As já
                  exibidas continuam aqui — tente novamente.
                </p>
              </div>
            ) : null}
            {hasMore ? (
              <div className="mt-4 flex flex-col items-center gap-2">
                <p className="text-xs text-territory-muted">
                  Mostrando {notifications.length} notificações — há anteriores.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised sm:w-auto"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                >
                  {loadingMore ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                      Carregando anteriores...
                    </>
                  ) : loadMoreError ? (
                    "Tentar carregar anteriores novamente"
                  ) : (
                    "Carregar notificações anteriores"
                  )}
                </Button>
              </div>
            ) : null}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
