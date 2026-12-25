import { Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { BusinessModulesSection } from "@/core/profiles/components/hub/BusinessModulesSection";
import { useProfileHub } from "@/core/profiles/hooks/useProfileHub";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { BusinessHouse } from "@/modules/business/components/BusinessHouse";
import { navigateToSafeRedirect } from "@/shared/utils/safeRedirect";
import "@/modules/business/styles/businessWorkspace.css";
import "./CentralEmpresasPage.css";

/**
 * CentralEmpresasPage
 *
 * Página lista de empresas na Central (/central/empresas).
 * Lista empresas do usuário com CTAs para acessar painel e criar nova empresa.
 */
interface CentralEmpresasPageProps {
  readonly billingEnabled: boolean;
}

export default function CentralEmpresasPage({
  billingEnabled,
}: CentralEmpresasPageProps) {
  const navigate = useNavigate();
  const profileHub = useProfileHub();
  const appUrls = useAppUrls();

  const handleNavigate = (url: string) => {
    if (/^https?:\/\//i.test(url)) {
      navigateToSafeRedirect(url, {
        allowAnyHttpOrigin: true,
        allowRelative: false,
        context: "central-business-module",
      });
      return;
    }

    navigate(url);
  };

  const handleCopy = (url: string, label: string) => {
    profileHub.copyToClipboard(url, label);
  };

  const handleCreateBusiness = () => {
    navigate(appUrls.business.create);
  };

  if (profileHub.loading) {
    return (
      <div className="biz-scope central-business-page" role="status" aria-label="Carregando suas empresas">
        <div className="h-8 w-56 max-w-full animate-pulse rounded-full bg-muted" />
        <div className="mt-6 h-20 animate-pulse rounded-3xl bg-muted" />
        <div className="mt-3 h-20 animate-pulse rounded-3xl bg-muted" />
      </div>
    );
  }

  if (profileHub.error) {
    return (
      <div className="biz-scope central-business-page">
        <h1 className="biz-title">Minhas empresas</h1>
        <section className="central-business-state" role="alert">
          <h2 className="biz-heading">Não foi possível carregar suas empresas</h2>
          <p>Elas continuam salvas. Tente de novo em alguns instantes.</p>
          <button
            type="button"
            className="biz-button"
            onClick={() => {
              void profileHub.refreshWorkspace();
            }}
          >
            Tentar novamente
          </button>
        </section>
      </div>
    );
  }

  if (profileHub.businessModules.length === 0) {
    return (
      <div className="biz-scope central-business-page">
        <h1 className="biz-title">Minhas empresas</h1>
        <section className="central-business-state">
          <BusinessHouse lit={0} total={4} />
          <h2 className="biz-heading">Seu negócio começa aqui</h2>
          <p>O cadastro é de graça e leva poucos minutos. Você completa o resto depois.</p>
          <button type="button" className="biz-button" onClick={handleCreateBusiness}>
            Criar empresa
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="biz-scope central-business-page">
      <header className="central-business-heading">
        <h1 className="biz-title">Minhas empresas</h1>
        <button type="button" className="biz-button" data-quiet onClick={handleCreateBusiness}>
          <Plus aria-hidden="true" /> Nova empresa
        </button>
      </header>
      <BusinessModulesSection
        showCreateAction={false}
        businessModules={profileHub.businessModules}
        billingEnabled={billingEnabled}
        showOnboarding={profileHub.showBusinessOnboarding}
        onCreateBusiness={handleCreateBusiness}
        onNavigate={handleNavigate}
        onCopy={handleCopy}
      />
    </div>
  );
}
