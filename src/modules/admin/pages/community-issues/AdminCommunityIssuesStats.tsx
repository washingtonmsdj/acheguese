import { AdminErrorState } from "@/core/admin/components/AdminErrorState";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { IssueStatsSummary } from "./AdminCommunityIssues.types";
import { resolveIssueStatsState } from "./AdminCommunityIssuesMetrics.model";

interface AdminCommunityIssuesStatsProps {
  stats?: Partial<IssueStatsSummary>;
}

export function AdminCommunityIssuesStats({ stats }: AdminCommunityIssuesStatsProps) {
  const state = resolveIssueStatsState(stats);
  if (state.kind === "invalid") {
    return <AdminErrorState title="Metricas de issues indisponiveis" description={state.reason} />;
  }
  const ready = state.kind === "ready" ? state.stats : null;
  const cards = [
    { label: "Total de Issues", value: ready?.total, className: "" },
    { label: "Abertos", value: ready?.aberto, className: "text-blue-600" },
    { label: "Em Andamento", value: ready?.em_andamento, className: "text-orange-600" },
    { label: "Resolvidos", value: ready?.resolvido, className: "text-green-600" },
    { label: "Sob Revisao", value: ready?.underReview, className: "text-red-600" },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-5">
      {cards.map((card) => (
        <Card key={card.label}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{card.label}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${card.className}`}>{card.value ?? "--"}</div>
            {ready === null ? <p className="mt-1 text-xs text-muted-foreground">Sem medicao disponivel</p> : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
