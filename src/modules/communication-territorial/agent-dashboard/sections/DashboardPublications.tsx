import { Card, CardContent } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { FileText } from "lucide-react";
import type {
  DashboardChannelView,
  DashboardPublicationView,
  DashboardTerritoryView,
} from "../../types/agentDashboardViewModels";

interface DashboardPublicationsProps {
  channel: DashboardChannelView;
  publications: DashboardPublicationView[];
  territories: DashboardTerritoryView[];
}

/**
 * Lista somente leitura: nao ha editor/filtro/exclusao ligados no cliente,
 * entao nenhum botao de acao e exibido. Metricas por publicacao
 * (visualizacoes/comentarios/compartilhamentos) nao tem fonte e foram
 * removidas em vez de mostrar zeros inventados.
 */
export function DashboardPublications({ publications }: DashboardPublicationsProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Publicações</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Publicações do canal (até 50 mais recentes). Criação e edição ainda não
          estão disponíveis neste dashboard.
        </p>
      </div>

      <div className="space-y-4">
        {publications.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <FileText className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
              <h3 className="mb-2 text-lg font-semibold text-foreground">Nenhuma publicação</h3>
              <p className="text-sm text-muted-foreground">
                Este canal ainda não tem publicações.
              </p>
            </CardContent>
          </Card>
        ) : (
          publications.map((pub) => (
            <Card key={pub.id} className="transition-shadow hover:shadow-md">
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 sm:flex-row">
                  {pub.media_url ? (
                    <div className="h-32 w-full flex-shrink-0 overflow-hidden rounded-lg bg-muted sm:w-32">
                      <img
                        src={pub.media_url}
                        alt={pub.title || "Publicação"}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : null}

                  <div className="min-w-0 flex-1">
                    <h3 className="mb-1 truncate text-lg font-semibold text-foreground">
                      {pub.title || "Sem título"}
                    </h3>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{pub.content ?? ""}</p>
                    <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      <Badge variant="secondary">
                        {new Date(pub.created_at).toLocaleDateString("pt-BR")}
                      </Badge>
                      {pub.status ? <Badge variant="outline">{pub.status}</Badge> : null}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
