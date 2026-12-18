import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { FileText, CalendarClock } from "lucide-react";
import type { DashboardChannelView, DashboardPublicationView } from "../../types/agentDashboardViewModels";

interface DashboardAnalyticsProps {
  channel: DashboardChannelView;
  publications: DashboardPublicationView[];
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Sem fonte de visualizacoes/alcance/engajamento no cliente: exibe somente
 * agregados reais das publicacoes carregadas (contagem, janela de 30 dias
 * por created_at e mais recentes). Nada de zeros ou percentuais inventados.
 */
export function DashboardAnalytics({ publications }: DashboardAnalyticsProps) {
  const cutoff = Date.now() - THIRTY_DAYS_MS;
  const lastThirtyDays = publications.filter(
    (pub) => new Date(pub.created_at).getTime() >= cutoff,
  ).length;
  const recent = publications
    .slice()
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Analytics</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Métricas calculadas das publicações carregadas. Visualizações, alcance e
          engajamento ainda não têm fonte de dados e não são exibidos.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Publicações carregadas (máx. 50)</CardDescription>
            <CardTitle className="text-3xl">{publications.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <FileText className="h-4 w-4" />
              <span>Publicadas no canal</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Publicadas nos últimos 30 dias</CardDescription>
            <CardTitle className="text-3xl">{lastThirtyDays}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarClock className="h-4 w-4" />
              <span>Por data de publicação</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Publicações Mais Recentes</CardTitle>
          <CardDescription>Ordenadas por data de publicação</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Nenhuma publicação ainda
            </div>
          ) : (
            <div className="space-y-4">
              {recent.map((pub, index) => (
                <div key={pub.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {index + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{pub.title || "Sem título"}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(pub.created_at).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
