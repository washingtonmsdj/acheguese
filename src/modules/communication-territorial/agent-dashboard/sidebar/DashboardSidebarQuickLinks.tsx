import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { ExternalLink, Eye } from "lucide-react";
import { communicationRoutes } from "@/core/communication-territorial/routes/communicationRoutes";
import type { DashboardChannelView } from "../../types/agentDashboardViewModels";

interface DashboardSidebarQuickLinksProps {
  channel: DashboardChannelView;
}

/** Apenas links reais; configuracoes/guia/ajuda sem destino foram removidos. */
export function DashboardSidebarQuickLinks({ channel }: DashboardSidebarQuickLinksProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Links Rápidos</CardTitle>
        <CardDescription>Acesso rápido a recursos</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Button variant="outline" size="sm" className="w-full justify-start" asChild>
          <a href={communicationRoutes.agent(channel.slug)} target="_blank" rel="noopener noreferrer">
            <Eye className="mr-2 h-4 w-4" />
            Ver Página Pública
            <ExternalLink className="ml-auto h-3 w-3" />
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}
