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
import {
  businessManagementRoutes,
  getBusinessManagementSectionLabel,
} from "@/core/business/utils/businessManagementRoutes";
import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import type { ActiveBusinessDashboardContextValue } from "@/modules/business/dashboard/businessDashboardContext";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { BusinessDashboardNavigation } from "../components/BusinessDashboardNavigation";
import type { BusinessManagementNavigationItem } from "../businessManagementNavigation";
import { BusinessManagementIdentity } from "../components/BusinessManagementIdentity";

export default function BusinessDashboardShellPage({ navigationItems }: {
  navigationItems: readonly BusinessManagementNavigationItem[];
}) {
  const { businessId } = useParams<{ businessId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { setModuleContext } = useMultiProfileContext();

  useEffect(() => {
    setModuleContext("business");
    return () => setModuleContext(null);
  }, [setModuleContext]);

  const { business, isLoading, error, notFound, retry } = useBusiness(
    businessId || "",
  );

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
      <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-6 sm:px-6 xl:px-8">
        <Skeleton className="h-8 w-full max-w-80" />
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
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

  const sectionLabel = getBusinessManagementSectionLabel(location.pathname);

  const outletContext: ActiveBusinessDashboardContextValue = {
    businessId,
    business,
    publicUrl,
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-3 px-4 py-3 sm:space-y-4 sm:px-6 sm:py-5 xl:px-8">
      <nav
        aria-label="Caminho da central"
        className="flex min-w-0 items-center gap-2 overflow-hidden text-xs text-muted-foreground sm:text-sm"
      >
        <button
          type="button"
          aria-label="Voltar para minhas empresas"
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 font-semibold text-foreground hover:text-primary sm:hidden"
          onClick={() => navigate(businessManagementRoutes.list())}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="hidden shrink-0 hover:text-foreground sm:inline"
          onClick={() => navigate("/central")}
        >
          Central
        </button>
        <span className="hidden sm:inline">/</span>
        <button
          type="button"
          className="hidden shrink-0 hover:text-foreground sm:inline"
          onClick={() => navigate(businessManagementRoutes.list())}
        >
          Empresas
        </button>
        <span className="hidden sm:inline">/</span>
        <span className="truncate font-medium text-foreground">
          {business.name}
        </span>
        <span className="hidden sm:inline">/</span>
        <span className="hidden shrink-0 sm:inline">{sectionLabel}</span>
      </nav>

      <div className="business-management-workspace">
        <div className="business-management-workspace__identity"><BusinessManagementIdentity business={business} publicUrl={publicUrl} /></div>
        <BusinessDashboardNavigation count={navItems.length} sectionLabel={sectionLabel}>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              aria-label={item.label}
              end={item.to === basePath}
              className="business-dashboard-nav__item"
            >
              <item.icon
                className="h-[18px] w-[18px] shrink-0 sm:h-4 sm:w-4"
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </BusinessDashboardNavigation>

        <div className="business-management-workspace__content">
          {/* key por empresa: trocar de empresa com cache quente (staleTime)
              não pode manter montada a página anterior — rascunhos de
              Localização/Horários/Anúncios da empresa A seriam exibidos e
              salvos na empresa B. Remontar descarta o estado da anterior. */}
          <Outlet key={businessId} context={outletContext} />
        </div>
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
