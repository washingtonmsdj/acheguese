import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { FileText, MapPin } from "lucide-react";
import type {
  DashboardChannelView,
  DashboardPublicationView,
  DashboardTerritoryView,
} from "../../types/agentDashboardViewModels";

interface DashboardSidebarStatsProps {
  channel: DashboardChannelView;
  publications: DashboardPublicationView[];
  territories: DashboardTerritoryView[];
}

/** Somente contagens reais dos dados carregados; sem metricas inventadas. */
export function DashboardSidebarStats({ publications, territories }: DashboardSidebarStatsProps) {
  const rows = [
    { label: "Publicações carregadas (máx. 50)", value: publications.length, icon: FileText },
    { label: "Territórios autorizados", value: territories.length, icon: MapPin },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Estatísticas Rápidas</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.label} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm">{row.label}</span>
                </div>
                <span className="text-sm font-bold">{row.value}</span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
