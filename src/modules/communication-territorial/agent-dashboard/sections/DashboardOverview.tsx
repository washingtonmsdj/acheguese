import { Card, CardContent } from "@/shared/components/ui/card";
import { FileText, MapPin } from "lucide-react";
import type {
  DashboardChannelView,
  DashboardPublicationView,
  DashboardTerritoryView,
} from "../../types/agentDashboardViewModels";

interface DashboardOverviewProps {
  channel: DashboardChannelView;
  publications: DashboardPublicationView[];
  territories: DashboardTerritoryView[];
  drafts: DashboardPublicationView[];
}

/**
 * Resumo apenas com contagens dos dados realmente carregados pelo hook
 * (publicacoes: ate 50 mais recentes; rascunhos: ate 20). Nao ha fonte de
 * alcance/visualizacoes/tendencia no cliente, entao nenhuma metrica desse
 * tipo e exibida.
 */
export function DashboardOverview({ publications, territories, drafts }: DashboardOverviewProps) {
  const stats = [
    { label: "Publicações carregadas (máx. 50)", value: publications.length, icon: FileText },
    { label: "Territórios autorizados", value: territories.length, icon: MapPin },
    { label: "Rascunhos carregados (máx. 20)", value: drafts.length, icon: FileText },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Visão Geral</h2>
        <p className="mt-1 text-sm text-muted-foreground">Resumo da atividade do canal</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} className="transition-shadow hover:shadow-md">
              <CardContent className="p-6">
                <div className="mb-3 flex items-center justify-between">
                  <div className="rounded-lg bg-muted p-2 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
                <p className="mb-1 text-3xl font-bold text-foreground">{stat.value}</p>
                <p className="text-sm text-muted-foreground">{stat.label}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
