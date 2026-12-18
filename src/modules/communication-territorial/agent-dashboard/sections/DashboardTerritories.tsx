import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { MapPin } from "lucide-react";
import type { DashboardChannelView, DashboardTerritoryView } from "../../types/agentDashboardViewModels";

interface DashboardTerritoriesProps {
  channel: DashboardChannelView;
  territories: DashboardTerritoryView[];
}

/**
 * Somente leitura: solicitacao de territorio e detalhe nao estao ligados no
 * cliente; seguidores/publicacoes por territorio nao tem fonte. Nenhum botao
 * morto nem metrica inventada e exibido.
 */
export function DashboardTerritories({ territories }: DashboardTerritoriesProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Territórios</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Áreas de cobertura autorizadas. Solicitação de novos territórios ainda
          não está disponível neste dashboard.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {territories.length === 0 ? (
          <Card className="md:col-span-2">
            <CardContent className="py-12 text-center">
              <MapPin className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
              <h3 className="mb-2 text-lg font-semibold text-foreground">Nenhum território autorizado</h3>
              <p className="text-sm text-muted-foreground">
                Este canal ainda não tem territórios de cobertura autorizados.
              </p>
            </CardContent>
          </Card>
        ) : (
          territories.map((territory) => {
            const place = [territory.city, territory.state].filter(Boolean).join(", ");
            return (
              <Card key={territory.id} className="transition-shadow hover:shadow-md">
                <CardHeader>
                  <CardTitle className="truncate text-lg">{territory.name || "Território"}</CardTitle>
                  {place ? <CardDescription className="mt-1">{place}</CardDescription> : null}
                </CardHeader>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
