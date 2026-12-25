import { useEffect, useMemo } from "react";
import { Link, NavLink, Outlet, useLocation, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

import { useBusiness } from "@/core/business/hooks/useBusiness";
import { useResolvedBusinessPublicUrl } from "@/core/business/hooks/useResolvedBusinessPublicUrl";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useDocumentIdentity } from "@/core/community-feed/hooks/useDocumentIdentity";
import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import type { ActiveBusinessDashboardContextValue } from "@/modules/business/dashboard/businessDashboardContext";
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

  const { business, isLoading } = useBusiness(businessId || "");
  const subject = getBusinessCategorySubject(business?.category);
  useDocumentIdentity(subject);

  const publicUrlContext = useMemo(() => {
    if (!business?.id || !business.slug || !business.geographic_path)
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
  ]);
  const { url: publicUrl } = useResolvedBusinessPublicUrl(publicUrlContext);

  if (isLoading) {
    return (
      <div className="biz-scope mx-auto w-full max-w-[76rem] space-y-4 px-4 py-4" role="status" aria-label="Carregando empresa">
        <Skeleton className="h-12 w-full max-w-80 rounded-2xl" />
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="h-56 w-full rounded-3xl" />
      </div>
    );
  }

  if (!businessId || !business) {
    return null;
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
        <Outlet context={outletContext} />
      </div>
    </div>
  );
}
