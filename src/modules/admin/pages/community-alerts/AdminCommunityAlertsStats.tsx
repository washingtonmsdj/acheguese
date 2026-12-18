import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { AdminErrorState } from "@/core/admin/components/AdminErrorState";
import type { AlertStatsSummary } from "./AdminCommunityAlerts.types";
import { resolveAlertStatsState } from "./AdminCommunityAlertsMetrics.model";

interface AdminCommunityAlertsStatsProps {
  stats?: Partial<AlertStatsSummary>;
}

export function AdminCommunityAlertsStats({ stats }: AdminCommunityAlertsStatsProps) {
  const state = resolveAlertStatsState(stats);

  if (state.kind === "invalid") {
    return (
      <AdminErrorState
        title="Estatisticas de alertas indisponiveis"
        description={state.reason}
      />
    );
  }

  // Sem medicao nao e zero: "--" ate a leitura confirmar os contadores.
  const cards = [
    {
      label: "Total de Alertas",
      value: state.kind === "ready" ? state.total : "--",
      className: "",
      helper: null as string | null,
    },
    {
      label: "Alertas Ativos",
      value: state.kind === "ready" ? state.active : "--",
      className: "text-green-600",
      helper: null as string | null,
    },
    {
      label: "Sob Revisao",
      value: state.kind === "ready" ? state.underReview : "--",
      className: "text-orange-600",
      helper: null as string | null,
    },
    {
      label: "Total de Reports",
      value: state.kind === "ready" ? state.totalReports : "--",
      className: "text-red-600",
      helper:
        state.kind === "ready"
          ? state.avgReportsPerAlert === null
            ? "Media: -- por alerta"
            : `Media: ${state.avgReportsPerAlert} por alerta`
          : "Sem medicao disponivel",
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.label}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {card.label}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${card.className}`}>{card.value}</div>
            {card.helper && (
              <p className="mt-1 text-xs text-muted-foreground">{card.helper}</p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
