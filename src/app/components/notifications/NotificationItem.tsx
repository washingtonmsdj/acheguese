import { formatDistanceToNow } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import {
  Check,
  Trash2,
  Info,
  CheckCircle,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import type { Notification } from "@/core/notifications";
import { cn } from "@/shared/utils/cn";
import { SafeLink } from "@/shared/components/security";
import { resolveNotificationActionTarget } from "@/app/config/notificationActionScope";

interface NotificationItemProps {
  notification: Notification;
  isPending: boolean;
  onDelete: (notificationId: string) => Promise<void>;
  onMarkAsRead: (notificationId: string) => Promise<void>;
}

const TYPE_LOOK = {
  success: { icon: CheckCircle, tone: "bg-territory-success/10 text-territory-success" },
  warning: { icon: AlertTriangle, tone: "bg-territory-warning/10 text-territory-warning" },
  error: { icon: XCircle, tone: "bg-territory-error/10 text-territory-error" },
  info: { icon: Info, tone: "bg-territory-info/10 text-territory-info" },
} as const;

const ACTION_CLASS =
  "h-11 w-11 rounded-full text-territory-muted hover:bg-territory-raised hover:text-territory-ink disabled:opacity-50";

export function NotificationItem({
  notification,
  isPending,
  onDelete,
  onMarkAsRead,
}: NotificationItemProps) {
  const handleMarkAsRead = async () => {
    if (!notification.read) {
      await onMarkAsRead(notification.id);
    }
  };

  const handleDelete = async () => {
    await onDelete(notification.id);
  };

  const actionTarget = resolveNotificationActionTarget(
    notification.action_url,
    notification.action_label,
  );

  const { icon: Icon, tone } = TYPE_LOOK[notification.type as keyof typeof TYPE_LOOK] ?? TYPE_LOOK.info;

  return (
    <li className="flex items-start gap-3 py-4 text-territory-ink">
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", tone)}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1 break-words">
        <h2
          className={cn(
            "mb-0 mt-0 text-base leading-snug",
            notification.read ? "font-medium" : "font-semibold",
          )}
        >
          {notification.title}
          {notification.read ? null : (
            <span className="ml-2 inline-block h-2 w-2 rounded-full bg-territory-brand align-middle">
              <span className="sr-only">Não lida</span>
            </span>
          )}
        </h2>
        <p className="mb-0 mt-0.5 text-territory-muted-strong">{notification.message}</p>
        {notification.created_at ? (
          <p className="mb-0 mt-1 text-sm text-territory-muted">
            {formatDistanceToNow(new Date(notification.created_at), {
              addSuffix: true,
              locale: ptBR,
            })}
          </p>
        ) : null}
        {actionTarget ? (
          <SafeLink
            href={actionTarget.href}
            allowInternal
            className="mt-1 inline-flex min-h-11 items-center font-semibold text-territory-brand"
          >
            {actionTarget.label}
          </SafeLink>
        ) : null}
      </div>

      <div className="-mr-2 flex shrink-0">
        {notification.read ? null : (
          <button
            type="button"
            className={ACTION_CLASS}
            onClick={handleMarkAsRead}
            disabled={isPending}
            aria-label="Marcar notificação como lida"
            title="Marcar como lida"
          >
            <Check className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={ACTION_CLASS}
          onClick={handleDelete}
          disabled={isPending}
          aria-label="Remover notificação"
          title="Remover notificação"
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
