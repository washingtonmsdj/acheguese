import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Calendar, Clock, FileText } from "lucide-react";
import type { DashboardChannelView, DashboardPublicationView } from "../../types/agentDashboardViewModels";

interface DashboardScheduleProps {
  channel: DashboardChannelView;
  publications: DashboardPublicationView[];
}

/**
 * Agendamento nao esta ligado no cliente (nem o hook carrega scheduled_at):
 * sem botoes mortos nem calendario placeholder. Se uma publicacao carregada
 * trouxer scheduled_at, ela e listada com a data real.
 */
export function DashboardSchedule({ publications }: DashboardScheduleProps) {
  const scheduledPublications = publications.filter((pub) => Boolean(pub.scheduled_at));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Calendário Editorial</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Agendamento de publicações ainda não está disponível neste dashboard.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Próximas Publicações</CardTitle>
          <CardDescription>Publicações agendadas entre as carregadas</CardDescription>
        </CardHeader>
        <CardContent>
          {scheduledPublications.length === 0 ? (
            <div className="py-8 text-center">
              <Clock className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
              <h3 className="mb-2 text-lg font-semibold text-foreground">Nenhuma publicação agendada</h3>
              <p className="text-sm text-muted-foreground">
                Não há publicações agendadas nos dados carregados deste canal.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {scheduledPublications.map((pub) => (
                <div key={pub.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-start sm:gap-4">
                  <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <FileText className="h-6 w-6 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="mb-1 truncate text-sm font-semibold text-foreground">
                      {pub.title || "Sem título"}
                    </h4>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        <span>{new Date(pub.scheduled_at as string).toLocaleDateString("pt-BR")}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        <span>
                          {new Date(pub.scheduled_at as string).toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Badge variant="secondary" className="self-start">Agendado</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
