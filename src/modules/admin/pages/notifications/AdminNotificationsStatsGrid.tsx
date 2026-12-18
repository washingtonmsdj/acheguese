import {
  Bell,
  Mail,
  Settings2,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type {
  AdminNotificationChannelStats,
  AdminNotificationSettingsStats,
  AdminNotificationStats,
} from "@/core/admin/services/AdminNotificationsService";
import {
  AdminStatsCard,
  AdminStatsGrid,
} from "@/core/admin/components";
import { formatPercent } from "./AdminNotifications.helpers";

interface AdminNotificationsStatsGridProps {
  stats?: AdminNotificationStats;
  settingsStats?: AdminNotificationSettingsStats;
  channelStats?: AdminNotificationChannelStats;
  statsError: boolean;
  settingsError: boolean;
  channelError: boolean;
  statsLoading: boolean;
  settingsLoading: boolean;
  channelLoading: boolean;
}

export function AdminNotificationsStatsGrid({
  stats,
  settingsStats,
  channelStats,
  statsError,
  settingsError,
  channelError,
  statsLoading,
  settingsLoading,
  channelLoading,
}: AdminNotificationsStatsGridProps) {
  return (
    <AdminStatsGrid>
      <AdminStatsCard
        title="Total de notificacoes"
        value={statsError || !stats ? "--" : stats.total}
        subtitle={
          statsError
            ? "Falha ao carregar estatisticas"
            : stats ? `${stats.last24h} criadas nas ultimas 24h` : "Sem medicao disponivel"
        }
        icon={Bell}
        loading={statsLoading}
      />
      <AdminStatsCard
        title="Backlog nao lido"
        value={statsError || !stats ? "--" : stats.unread}
        subtitle={
          statsError
            ? "Falha ao carregar backlog"
            : stats ? `${stats.urgentPriority} urgentes e ${stats.highPriority} altas` : "Sem medicao disponivel"
        }
        icon={ShieldCheck}
        iconColor="text-orange-600"
        loading={statsLoading}
      />
      <AdminStatsCard
        title="Usuarios impactados"
        value={statsError || !stats ? "--" : stats.uniqueUsers}
        subtitle={
          statsError
            ? "Falha ao carregar impacto"
            : stats ? `${stats.last7d} registros nos ultimos 7 dias` : "Sem medicao disponivel"
        }
        icon={UserRound}
        iconColor="text-sky-600"
        loading={statsLoading}
      />
      <AdminStatsCard
        title="Settings configurados"
        value={settingsError || !settingsStats ? "--" : settingsStats.totalUsersWithSettings}
        subtitle={
          settingsError
            ? "Falha ao carregar preferencias"
            : !settingsStats
              ? "Sem medicao disponivel"
              : settingsStats.totalUsersWithSettings > 0
                ? `${formatPercent(
                    settingsStats.pushEnabled,
                    settingsStats.totalUsersWithSettings,
                  )} com push ativo`
                : "Nenhum usuario com settings"
        }
        icon={Settings2}
        iconColor="text-emerald-600"
        loading={settingsLoading}
      />
      <AdminStatsCard
        title="Push ativos"
        value={channelError || !channelStats ? "--" : channelStats.activePushSubscriptions}
        subtitle={
          channelError
            ? "Falha ao carregar canais push"
            : channelStats ? `${channelStats.inactivePushSubscriptions} inativos` : "Sem medicao disponivel"
        }
        icon={Bell}
        iconColor="text-indigo-600"
        loading={channelLoading}
      />
      <AdminStatsCard
        title="E-mails com falha (24h)"
        value={channelError || !channelStats ? "--" : channelStats.emailFailed24h}
        subtitle={
          channelError
            ? "Falha ao carregar auditoria de e-mail"
            : channelStats ? `${channelStats.emailDelivered24h} entregues em 24h` : "Sem medicao disponivel"
        }
        icon={Mail}
        iconColor="text-rose-600"
        loading={channelLoading}
      />
    </AdminStatsGrid>
  );
}
