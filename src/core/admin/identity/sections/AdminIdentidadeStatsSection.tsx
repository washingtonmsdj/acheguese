/**
 * AdminIdentidadeStatsSection Component
 *
 * Grid de estatísticas de identidade. Sem leitura confirmada nenhum card
 * afirma zero; erro de atualização preserva a última leitura (stale).
 */

import { UserCog, AlertTriangle, ShieldCheck, MapPin, Star } from "lucide-react";
import { AdminStatsGrid, AdminStatsCard } from "@/core/admin/components";
import type { AdminIdentidadeStatsSectionProps, ProfileStats } from "./types";
import { deriveIdentityStatsState, identityCount } from "./AdminIdentidade.model";

function cardValue(
  stats: ProfileStats | null,
  key: keyof ProfileStats,
): string | number {
  if (!stats) return "--";
  return identityCount(stats[key]) ?? "--";
}

function cardSubtitle(
  stats: ProfileStats | null,
  stale: boolean,
  build: (count: (key: keyof ProfileStats) => number | null) => string | null,
): string {
  if (!stats) return "Leitura indisponível nesta tentativa";
  const text = build((key) => identityCount(stats[key]));
  if (text === null) return "Contagem indisponível nesta leitura";
  return stale ? `Última leitura confirmada · ${text}` : text;
}

export function AdminIdentidadeStatsSection({ stats, loading, error }: AdminIdentidadeStatsSectionProps) {
  const state = deriveIdentityStatsState(stats, loading, error);
  const confirmed = state.kind === "ready" ? state.stats : null;
  const stale = state.kind === "ready" && state.stale;
  const isLoading = state.kind === "loading";

  return (
    <AdminStatsGrid>
      <AdminStatsCard
        title="Perfis totais"
        value={cardValue(confirmed, "totalProfiles")}
        subtitle={cardSubtitle(confirmed, stale, (count) => {
          const pub = count("publicProfiles");
          const priv = count("privateProfiles");
          const unknown = count("unknownVisibilityProfiles");
          return pub === null || priv === null
            ? null
            : `${pub} publicos, ${priv} privados e ${unknown ?? 0} sem visibilidade provada`;
        })}
        icon={UserCog}
        loading={isLoading}
      />
      <AdminStatsCard
        title="Username em risco"
        value={cardValue(confirmed, "publicWithoutUsername")}
        subtitle={cardSubtitle(confirmed, stale, (count) => {
          const missing = count("missingUsername");
          return missing === null ? null : `${missing} perfis sem username`;
        })}
        icon={AlertTriangle}
        iconColor="text-red-600"
        loading={isLoading}
      />
      <AdminStatsCard
        title="Contas multi-profile"
        value={cardValue(confirmed, "multiProfileUsers")}
        subtitle={cardSubtitle(confirmed, stale, (count) => {
          const linked = count("withLinkedEntities");
          return linked === null ? null : `${linked} perfis com vinculos`;
        })}
        icon={ShieldCheck}
        iconColor="text-violet-600"
        loading={isLoading}
      />
      <AdminStatsCard
        title="Residencias auditaveis"
        value={cardValue(confirmed, "withResidence")}
        subtitle={cardSubtitle(confirmed, stale, (count) => {
          const verified = count("withVerifiedResidence");
          return verified === null ? null : `${verified} verificadas`;
        })}
        icon={MapPin}
        iconColor="text-sky-600"
        loading={isLoading}
      />
      <AdminStatsCard
        title="Escopos configurados"
        value={cardValue(confirmed, "withScopedPreferences")}
        subtitle={cardSubtitle(confirmed, stale, (count) => {
          const notifications = count("withNotificationScope");
          return notifications === null
            ? null
            : `${notifications} com notificacoes configuradas`;
        })}
        icon={ShieldCheck}
        iconColor="text-emerald-600"
        loading={isLoading}
      />
      <AdminStatsCard
        title="Reputacao rastreavel"
        value={cardValue(confirmed, "withExternalReputation")}
        subtitle={cardSubtitle(confirmed, stale, (count) => {
          const multi = count("withMultiOriginReputation");
          return multi === null ? null : `${multi} perfis com 2+ origens`;
        })}
        icon={Star}
        iconColor="text-amber-600"
        loading={isLoading}
      />
    </AdminStatsGrid>
  );
}
