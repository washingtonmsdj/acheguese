import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Building2, Shield, Sparkles } from "lucide-react";

import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useProfileHub } from "@/core/profiles/hooks/useProfileHub";
import { useSessionContext } from "@/core/session";
import { centralRoutes } from "@/modules/central/routes/centralRoutes";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";

interface CentralHubPageProps {
  readonly businessEnabled: boolean;
}

export default function CentralHubPage({
  businessEnabled,
}: CentralHubPageProps) {
  const navigate = useNavigate();
  const { user } = useSessionContext();
  const profileHub = useProfileHub();

  if (!user) {
    return null;
  }

  // Erro/loading da leitura do workspace NAO e estado vazio: businessModules
  // cai para [] no fallback, entao sem este gate o hub oferecia "Cadastre sua
  // empresa" (vazio falso) para quem ja tem empresa. So decidir vazio vs
  // lista depois de leitura concluida com sucesso.
  const workspacePending = profileHub.loading;
  const workspaceFailed = !workspacePending && Boolean(profileHub.error);
  const workspaceReady = !workspacePending && !workspaceFailed;
  const hasBusinesses =
    businessEnabled && workspaceReady && profileHub.businessModules.length > 0;
  const isAdmin = Boolean(
    (profileHub.identity?.reputation as
      | { is_moderator?: boolean }
      | undefined)?.is_moderator,
  );

  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-8 text-territory-ink">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-territory-ink">Central</h1>
          <p className="text-territory-muted">
            Hub de gestão das suas empresas no Achegue-se.
          </p>
        </div>
        <Button
          variant="outline"
          className="w-full gap-2 border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised sm:w-auto"
          onClick={() => navigate("/")}
        >
          Ir para o site
          <ArrowUpRight className="h-4 w-4" />
        </Button>
      </div>

      {workspacePending ? (
        <section role="status" aria-label="Carregando suas empresas" className="space-y-4">
          <div className="h-5 w-56 max-w-full animate-pulse rounded-md bg-territory-raised" />
          <div className="h-32 animate-pulse rounded-lg bg-territory-raised" />
        </section>
      ) : null}

      {workspaceFailed ? (
        <section className="space-y-4">
          <Card className="rounded-lg border-territory-border bg-territory-surface text-territory-ink" role="alert">
            <CardHeader>
              <CardTitle className="text-territory-ink">
                Não foi possível carregar suas empresas
              </CardTitle>
              <CardDescription className="text-territory-muted">
                A leitura da sua Central não terminou corretamente, então não
                dá para confirmar se você já tem empresas. Tente novamente
                antes de criar uma nova.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full bg-territory-sun text-territory-ink hover:bg-territory-sun/90 sm:w-auto"
                onClick={() => {
                  void profileHub.refreshWorkspace();
                }}
              >
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {workspaceReady && (hasBusinesses || isAdmin) ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-territory-ink">Suas áreas de gestão</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {hasBusinesses ? (
              <Card className="rounded-lg border-territory-brand/20 bg-territory-brand/[0.05] text-territory-ink">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-territory-ink">
                    <Building2 className="h-5 w-5 text-territory-brand" />
                    Minhas Empresas
                  </CardTitle>
                  <CardDescription className="text-territory-muted">
                    Gerencie dados, operação e presença local das suas empresas.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <Badge
                      variant="secondary"
                      className="bg-territory-raised text-territory-ink"
                    >
                      {profileHub.businessModules.length} vinculada(s)
                    </Badge>
                    <Button
                      className="w-full bg-territory-sun text-territory-ink hover:bg-territory-sun/90 sm:w-auto"
                      onClick={() => navigate(businessManagementRoutes.list())}
                    >
                      Acessar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {isAdmin ? (
              <Card className="rounded-lg border-territory-brand/20 bg-territory-brand/[0.05] text-territory-ink">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-territory-ink">
                    <Shield className="h-5 w-5 text-territory-brand" />
                    Administração
                  </CardTitle>
                  <CardDescription className="text-territory-muted">
                    Acesso ao painel administrativo do sistema.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    className="w-full bg-territory-sun text-territory-ink hover:bg-territory-sun/90 sm:w-auto"
                    onClick={() => navigate(centralRoutes.admin.home)}
                  >
                    Acessar admin
                  </Button>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </section>
      ) : null}

      {businessEnabled && workspaceReady && !hasBusinesses ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-territory-ink">Comece a gerenciar</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card className="border-territory-border bg-territory-surface text-territory-ink">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-territory-ink">
                  <Building2 className="h-5 w-5 text-territory-brand" />
                  Cadastre sua empresa
                </CardTitle>
                <CardDescription className="text-territory-muted">
                  Crie e gerencie seu negócio no Achegue-se.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  className="w-full border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised"
                  variant="outline"
                  onClick={() => navigate(businessManagementRoutes.create())}
                >
                  <Sparkles className="mr-2 h-4 w-4 text-territory-brand" />
                  Criar empresa
                </Button>
              </CardContent>
            </Card>
          </div>
        </section>
      ) : null}
    </div>
  );
}
