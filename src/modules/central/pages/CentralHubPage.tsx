import { useNavigate } from "react-router-dom";
import { Building2, ChevronRight, Shield } from "lucide-react";

import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useProfileHub } from "@/core/profiles/hooks/useProfileHub";
import { useSessionContext } from "@/core/session";
import { BusinessHouse } from "@/modules/business/components/BusinessHouse";
import { centralRoutes } from "@/core/routing/config/centralRoutes";
import "@/modules/business/styles/businessWorkspace.css";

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

  const businessCount = profileHub.businessModules.length;

  return (
    <div className="biz-scope mx-auto w-full max-w-3xl text-territory-ink">
      <h1 className="biz-title">Central</h1>
      <p className="biz-lead">Tudo o que você administra no Achegue-se.</p>

      {workspacePending ? (
        <p role="status" className="mt-6 text-territory-muted-strong">
          Carregando suas empresas…
        </p>
      ) : null}

      {workspaceFailed ? (
        <div role="alert" className="mt-6 rounded-3xl bg-territory-raised p-6">
          <h2 className="biz-heading">Não foi possível carregar suas empresas</h2>
          <p className="mt-1 text-territory-muted-strong">
            Talvez você já tenha uma. Tente de novo antes de cadastrar outra.
          </p>
          <button
            type="button"
            className="biz-button mt-4"
            onClick={() => void profileHub.refreshWorkspace()}
          >
            Tentar novamente
          </button>
        </div>
      ) : null}

      {workspaceReady && (hasBusinesses || isAdmin) ? (
        <div className="biz-rows mt-6">
          {hasBusinesses ? (
            <button type="button" onClick={() => navigate(businessManagementRoutes.list())}>
              <span className="biz-rows__icon" aria-hidden="true"><Building2 /></span>
              <span className="biz-rows__copy">
                <strong>Minhas empresas</strong>
                <small>{businessCount} {businessCount === 1 ? "empresa" : "empresas"}</small>
              </span>
              <ChevronRight className="biz-rows__go" aria-hidden="true" />
            </button>
          ) : null}
          {isAdmin ? (
            <button type="button" onClick={() => navigate(centralRoutes.admin.home)}>
              <span className="biz-rows__icon" aria-hidden="true"><Shield /></span>
              <span className="biz-rows__copy">
                <strong>Administração</strong>
                <small>Painel administrativo do sistema</small>
              </span>
              <ChevronRight className="biz-rows__go" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}

      {businessEnabled && workspaceReady && !hasBusinesses ? (
        <section className="mt-6 grid justify-items-start gap-4 rounded-3xl bg-territory-brand/10 p-6">
          <BusinessHouse lit={0} total={4} />
          <div>
            <h2 className="biz-heading">Cadastre sua empresa</h2>
            <p className="mt-1 text-territory-muted-strong">
              É de graça. Quem mora perto passa a encontrar você na busca e no mapa.
            </p>
          </div>
          <button type="button" className="biz-button" onClick={() => navigate(businessManagementRoutes.create())}>
            Começar cadastro
          </button>
        </section>
      ) : null}
    </div>
  );
}
