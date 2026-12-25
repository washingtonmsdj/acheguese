import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";

import { BusinessTile } from "@/core/business/components/BusinessTile";
import type { Business } from "@/core/business/types/Business";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { getBusinessStatusPresentation } from "../presentation/businessStatusPresentation";
import "./BusinessManagementIdentity.css";

export type BusinessManagementIdentityData = Pick<Business, "name"> &
  Partial<
    Pick<
      Business,
      | "logo_url"
      | "category"
      | "status"
      | "location"
      | "business_city"
      | "business_state"
    >
  >;

export function BusinessManagementIdentity({
  business,
  publicUrl,
}: {
  business: BusinessManagementIdentityData;
  publicUrl?: string | null;
}) {
  const status = business.status ? getBusinessStatusPresentation(business.status) : null;

  return (
    <section className="business-management-identity" aria-label="Empresa em gestão">
      <BusinessTile
        category={business.category}
        logoUrl={resolveMediaAssetSource(business.logo_url)}
      />
      <div className="business-management-identity__copy">
        <strong>{business.name}</strong>
        <p>
          {business.category ? <span>{getBusinessCategoryLabel(business.category)}</span> : null}
          {status ? (
            <span className="biz-status" data-tone={status.tone}>{status.label}</span>
          ) : null}
        </p>
      </div>
      {publicUrl && business.status === "active" ? (
        <Link to={publicUrl} aria-label="Ver página pública">
          <span>Ver página</span> <ArrowUpRight aria-hidden="true" />
        </Link>
      ) : null}
    </section>
  );
}
