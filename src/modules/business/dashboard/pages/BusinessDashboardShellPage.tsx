import { useEffect, useMemo } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { ArrowLeft, CircleAlert } from "lucide-react";

import { useBusiness } from "@/core/business/hooks/useBusiness";
import { useResolvedBusinessPublicUrl } from "@/core/business/hooks/useResolvedBusinessPublicUrl";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useDocumentIdentity } from "@/core/community-feed/hooks/useDocumentIdentity";
import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import type { ActiveBusinessDashboardContextValue } from "@/modules/business/dashboard/businessDashboardContext";
import { Button } from "@/shared/components/ui/button";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { BusinessDashboardNavigation } from "../components/BusinessDashboardNavigation";
import type { BusinessManagementNavigationItem } from "../businessManagementNavigation";
import { BusinessManagementIdentity } from "../components/BusinessManagementIdentity";

export default function BusinessDashboardShellPage({ navigationItems }: {
  navigationItems: readonly BusinessManagementNavigationItem[];
}) {
  const { businessId } = useParams<{ businessId: string }>();
  const location = useLocation();
  const { setModuleContext } = useMultiProfileContext();

  useEffect(() => {
    setModuleContext("business");
    return () => setModuleContext(null);
  }, [setModuleContext]);

  const { business, isLoading, error, notFound, retry } = useBusiness(
    businessId || "",
  );
  const subject = getBusinessCategorySubject(business?.category);
  useDocumentIdentity(subject);

  // SSOT fail-closed: a página pública só existe para empresa `active`
  // provada. Sem esse gate na fonte, toda superfície da Central que lê
  // `publicUrl` do contexto (Detalhes, Fotos, CTA de campanha, link
  // premium) expõe link morto de empresa pending/suspended/inactive ou
  // de status desconhecido — cada página gatear por conta própria já
  // deixou resíduo (337A). Não-ativa nem resolve URL.
  const publicUrlContext = useMemo(() => {
    if (
      business?.status !== "active" ||
      !business.id ||
      !business.slug ||
      !business.geographic_path
    )
      return null;
    return {
      id: business.id,
      slug: business.slug,
      is_premium: business.is_premium,
      geographic_path: business.geographic_path,
    };
  }, [
    business?.geographic_path,
    business?.id,
    business?.is_premium,
    business?.slug,
    business?.status,
  ]);
  const { url: resolvedPublicUrl } =
    useResolvedBusinessPublicUrl(publicUrlContext);
  const publicUrl =
    business?.status === "active" ? resolvedPublicUrl : null;

  if (isLoading) {
    return (
      <div className="biz-scope mx-auto w-full max-w-[76rem] space-y-4 px-4 py-4" role="status" aria-label="Carregando empresa">
        <Skeleton className="h-12 w-full max-w-80 rounded-2xl" />
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="h-56 w-full rounded-3xl" />
      </div>
    );
  }

  // Erro de carga e empresa inexistente são estados distintos: nunca
  // renderizar tela em branco (erro ≠ vazio) nem afirmar "não encontrada"
  // quando a consulta apenas falhou.
  if (!businessId || notFound) {
    return (
      <BusinessDashboardShellNotice
        title="Empresa não encontrada"
        description="Esta empresa não existe ou não está mais disponível para a sua conta."
      />
    );
  }

  if (error || !business) {
    return (
      <BusinessDashboardShellNotice
        title="Não foi possível carregar a empresa"
        description="A consulta falhou agora. Tente novamente; se persistir, volte para a lista de empresas."
        onRetry={retry}
      />
    );
  }

  const basePath = businessManagementRoutes.overview(businessId);
  const navItems = navigationItems.map((item) => ({
    ...item, to: item.buildRoute(businessId),
  }));

  const outletContext: ActiveBusinessDashboardContextValue = {
    businessId,
    business,
    publicUrl,
  };

  return (
    <div className="biz-scope biz-shell community-scope community-subject" data-subject={subject}>
      <div className="biz-shell__top">
        <Link className="biz-back" to={businessManagementRoutes.list()} aria-label="Voltar para minhas empresas">
          <ArrowLeft aria-hidden="true" />
        </Link>
        <BusinessManagementIdentity business={business} publicUrl={publicUrl} />
      </div>

      <BusinessDashboardNavigation activeKey={location.pathname}>
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            aria-label={item.label}
            end={item.to === basePath}
            className="business-dashboard-nav__item"
          >
            <item.icon aria-hidden="true" />
            <span className="business-dashboard-nav__long">{item.label}</span>
            <span className="business-dashboard-nav__short">{item.mobileLabel}</span>
          </NavLink>
        ))}
      </BusinessDashboardNavigation>

      <div className="biz-shell__content">
        {/* key por empresa: sem ela, trocar de empresa manteria aberto o
            rascunho da anterior e ele seria salvo na empresa errada. */}
        <Outlet key={businessId} context={outletContext} />
      </div>
    </div>
  );
}

function BusinessDashboardShellNotice({
  title,
  description,
  onRetry,
}: {
  title: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 xl:px-8">
      <section
        role="alert"
        className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-5 text-center sm:p-6"
      >
        <CircleAlert
          className="mx-auto h-8 w-8 text-muted-foreground"
          aria-hidden="true"
        />
        <h1 className="mt-3 text-lg font-bold text-foreground">{title}</h1>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {description}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {onRetry ? (
            <Button type="button" className="min-h-11" onClick={onRetry}>
              Tentar novamente
            </Button>
          ) : null}
          <Button asChild variant="outline" className="min-h-11">
            <Link to={businessManagementRoutes.list()}>
              Voltar para minhas empresas
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
