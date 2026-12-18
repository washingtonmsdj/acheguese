import { TrendingUp } from "lucide-react";
import { AdminErrorState } from "@/core/admin/components/AdminErrorState";
import type { IssueCategory } from "@/core/community-issues/domain/types";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { IssueAdminItem, IssueResolutionRate } from "./AdminCommunityIssues.types";
import {
  resolveCategoryStatsState,
  resolveResolutionRateState,
  resolveTopSupportedState,
} from "./AdminCommunityIssuesMetrics.model";

interface AdminCommunityIssuesAnalyticsProps {
  resolutionRate?: Partial<IssueResolutionRate>;
  topSupported?: IssueAdminItem[];
  categoryStats?: Partial<Record<IssueCategory, number>>;
}

export function AdminCommunityIssuesAnalytics({
  resolutionRate,
  topSupported,
  categoryStats,
}: AdminCommunityIssuesAnalyticsProps) {
  const rateState = resolveResolutionRateState(resolutionRate);
  const topState = resolveTopSupportedState(topSupported);
  const categoryState = resolveCategoryStatsState(categoryStats);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Taxa de Resolucao</CardTitle></CardHeader>
        <CardContent>
          {rateState.kind === "invalid" ? (
            <AdminErrorState title="Taxa de resolucao indisponivel" description={rateState.reason} />
          ) : rateState.kind === "unavailable" ? (
            <p className="py-4 text-center text-muted-foreground">Sem medicao disponivel</p>
          ) : rateState.kind === "empty" ? (
            <p className="py-4 text-center text-muted-foreground">Nenhum issue registrado</p>
          ) : (
            <div className="text-center">
              <div className="text-4xl font-bold text-green-600">{rateState.rate}%</div>
              <p className="mt-2 text-sm text-muted-foreground">
                {rateState.resolved} resolvidos de {rateState.total} total
              </p>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" /> Issues Mais Apoiados
          </CardTitle>
        </CardHeader>
        <CardContent>
          {topState.kind === "invalid" ? (
            <AdminErrorState title="Ranking de apoios indisponivel" description={topState.reason} />
          ) : topState.kind === "unavailable" ? (
            <p className="py-4 text-center text-muted-foreground">Sem medicao disponivel</p>
          ) : topState.kind === "empty" ? (
            <p className="py-4 text-center text-muted-foreground">Nenhum issue apoiado</p>
          ) : (
            <div className="space-y-3">
              {topState.issues.slice(0, 5).map((issue, index) => (
                <div key={issue.id} className="flex items-center justify-between">
                  <div className="flex-1">
                    <p className="truncate text-sm font-medium">#{index + 1} - {issue.title}</p>
                    <p className="text-xs text-muted-foreground">{issue.neighborhood_display}</p>
                  </div>
                  <Badge variant="outline">{issue.support_count} apoios</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card className="md:col-span-2">
        <CardHeader><CardTitle>Issues por Categoria</CardTitle></CardHeader>
        <CardContent>
          {categoryState.kind === "invalid" ? (
            <AdminErrorState title="Issues por categoria indisponiveis" description={categoryState.reason} />
          ) : categoryState.kind === "unavailable" ? (
            <p className="py-4 text-center text-muted-foreground">Sem medicao disponivel</p>
          ) : categoryState.kind === "empty" ? (
            <p className="py-4 text-center text-muted-foreground">Nenhum issue registrado</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {categoryState.entries.map((entry) => (
                <div key={entry.category} className="flex items-center justify-between rounded-lg border p-3">
                  <p className="text-sm">{entry.label}</p>
                  <Badge variant="outline">{entry.count}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
