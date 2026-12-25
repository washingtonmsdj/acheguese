import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Users, Shield, Edit } from "lucide-react";
import type { DashboardChannelView } from "../../types/agentDashboardViewModels";

interface DashboardTeamProps {
  channel: DashboardChannelView;
}

/**
 * Gestao de equipe nao esta ligada no cliente e nenhum membro e carregado:
 * nao afirmar "nenhum membro" nem exibir convite morto. Apenas as funcoes
 * previstas, com o estado honesto da superficie.
 */
export function DashboardTeam({ channel }: DashboardTeamProps) {
  const channelName = channel.public_name || channel.name || "canal";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Equipe</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Editores e colaboradores de {channelName}. A gestão de equipe ainda não
          está disponível neste dashboard.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Funções e permissões</CardTitle>
          <CardDescription>Entenda as diferentes funções da equipe</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-2 flex items-center gap-2">
                <Shield className="h-5 w-5 text-primary" />
                <h4 className="font-semibold text-foreground">Administrador</h4>
              </div>
              <p className="text-sm text-muted-foreground">
                Acesso total, incluindo configurações e gestão de equipe
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-2 flex items-center gap-2">
                <Edit className="h-5 w-5 text-primary" />
                <h4 className="font-semibold text-foreground">Editor</h4>
              </div>
              <p className="text-sm text-muted-foreground">Pode criar, editar e publicar conteúdo</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-2 flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                <h4 className="font-semibold text-foreground">Colaborador</h4>
              </div>
              <p className="text-sm text-muted-foreground">Pode criar rascunhos que precisam de aprovação</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Membros da Equipe</CardTitle>
          <CardDescription>Pessoas com acesso ao canal</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="py-12 text-center">
            <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
            <h3 className="mb-2 text-lg font-semibold text-foreground">Equipe indisponível</h3>
            <p className="text-sm text-muted-foreground">
              Os membros do canal ainda não são carregados neste dashboard.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
