import { Card, CardContent } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { FileText } from "lucide-react";
import type {
  DashboardChannelView,
  DashboardPublicationView,
  DashboardTerritoryView,
} from "../../types/agentDashboardViewModels";

interface DashboardDraftsProps {
  channel: DashboardChannelView;
  drafts: DashboardPublicationView[];
  territories: DashboardTerritoryView[];
}

/**
 * Lista somente leitura: editor/publicacao/exclusao de rascunho nao estao
 * ligados neste dashboard, entao nenhum botao de acao e exibido.
 */
export function DashboardDrafts({ drafts }: DashboardDraftsProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Rascunhos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Publicações em andamento (até 20). Edição e publicação ainda não estão
          disponíveis neste dashboard.
        </p>
      </div>

      <div className="space-y-4">
        {drafts.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <FileText className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
              <h3 className="mb-2 text-lg font-semibold text-foreground">Nenhum rascunho</h3>
              <p className="text-sm text-muted-foreground">Seus rascunhos aparecerão aqui</p>
            </CardContent>
          </Card>
        ) : (
          drafts.map((draft) => (
            <Card key={draft.id} className="transition-shadow hover:shadow-md">
              <CardContent className="p-6">
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="mb-1 truncate text-lg font-semibold text-foreground">
                      {draft.title || "Sem título"}
                    </h3>
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {draft.content || "Sem conteúdo"}
                    </p>
                  </div>
                  <Badge variant="outline">Rascunho</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Última edição:{" "}
                  {new Date(draft.updated_at || draft.created_at).toLocaleDateString("pt-BR")}
                </p>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
