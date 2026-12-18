import { Filter, TrendingUp } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import {
  getAlertCategoryLabel,
  type AlertCategory,
} from "@/core/community/alerts";
import type { AlertAdminItem } from "./AdminCommunityAlerts.types";
import {
  resolveCategoryStatsState,
  resolveTopReportedState,
} from "./AdminCommunityAlertsMetrics.model";

interface AdminCommunityAlertsAnalyticsProps {
  topReported?: AlertAdminItem[];
  categoryStats?: Partial<Record<AlertCategory, number>>;
}

export function AdminCommunityAlertsAnalytics({
  topReported,
  categoryStats,
}: AdminCommunityAlertsAnalyticsProps) {
  const topState = resolveTopReportedState(topReported);
  const categoryState = resolveCategoryStatsState(categoryStats);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Alertas Mais Reportados
          </CardTitle>
        </CardHeader>
        <CardContent>
          {topState.kind === "ready" ? (
            <div className="space-y-3">
              {topState.alerts.map((alert, index) => (
                <div key={alert.id} className="flex items-center justify-between">
                  <div className="flex-1">
                    <p className="text-sm font-medium">
                      #{index + 1} - {getAlertCategoryLabel(alert.category)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {alert.neighborhood_display}
                    </p>
                  </div>
                  <Badge variant="destructive">{alert.report_count} reports</Badge>
                </div>
              ))}
            </div>
          ) : topState.kind === "empty" ? (
            <p className="py-4 text-center text-muted-foreground">
              Nenhum alerta reportado
            </p>
          ) : topState.kind === "invalid" ? (
            <p className="py-4 text-center text-destructive">
              Alertas reportados indisponiveis: {topState.reason}
            </p>
          ) : (
            <p className="py-4 text-center text-muted-foreground">
              Sem medicao disponivel
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Alertas por Categoria
          </CardTitle>
        </CardHeader>
        <CardContent>
          {categoryState.kind === "ready" ? (
            <div className="space-y-3">
              {categoryState.entries.map((entry) => (
                <div key={entry.category} className="flex items-center justify-between">
                  <p className="text-sm">{entry.label}</p>
                  <Badge variant="outline">{entry.count}</Badge>
                </div>
              ))}
            </div>
          ) : categoryState.kind === "empty" ? (
            <p className="py-4 text-center text-muted-foreground">Nenhum dado disponivel</p>
          ) : categoryState.kind === "invalid" ? (
            <p className="py-4 text-center text-destructive">
              Alertas por categoria indisponiveis: {categoryState.reason}
            </p>
          ) : (
            <p className="py-4 text-center text-muted-foreground">
              Sem medicao disponivel
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
