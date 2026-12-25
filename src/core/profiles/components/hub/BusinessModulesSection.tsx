/**
 * BusinessModulesSection - gestão das empresas vinculadas ao perfil.
 *
 * O runtime ativo do MVP expõe somente Business. Recursos pós-MVP podem
 * permanecer no snapshot/contratos preservados, mas não entram nesta UI
 * enquanto seus módulos estiverem pausados.
 */

import { BadgeCheck } from "lucide-react";
import { EmptyPanel } from "./EmptyPanel";
import { BusinessTile } from "@/core/business/components/BusinessTile";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { Button } from "@/shared/components/ui/button";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";

import type { ProfileBusinessModuleSnapshot } from "@/core/profiles/services/ProfileBusinessTypes";

interface BusinessModulesSectionProps {
  showCreateAction?: boolean;
  businessModules: readonly ProfileBusinessModuleSnapshot[];
  billingEnabled: boolean;
  showOnboarding: boolean;
  onCreateBusiness: () => void;
  onNavigate: (url: string) => void;
  onCopy: (url: string, label: string) => void;
}

function formatPlanLabel(value?: string | null): string {
  switch (value) {
    case "free":
      return "Free";
    case "pro":
      return "Pro";
    case "delivery":
      return "Delivery";
    case "basic":
      return "Básico";
    case "premium":
      return "Premium";
    case "enterprise":
      return "Enterprise";
    default:
      return value ? value[0].toUpperCase() + value.slice(1) : "Básico";
  }
}

export function BusinessModulesSection({
  showCreateAction = true,
  businessModules,
  billingEnabled,
  showOnboarding,
  onCreateBusiness,
  onNavigate,
  onCopy,
}: BusinessModulesSectionProps) {
  if (businessModules.length === 0) {
    return showOnboarding ? (
      <EmptyPanel
        title="Nenhuma empresa ainda"
        description="Crie uma empresa para começar a usar o painel."
        actionLabel="Criar empresa"
        onAction={onCreateBusiness}
      />
    ) : (
      <p className="rounded-2xl bg-territory-raised p-5 text-territory-muted-strong">
        Este perfil não administra nenhuma empresa no momento.
      </p>
    );
  }

  return (
    <div>
      {showCreateAction ? (
        <Button className="mb-4 min-h-11 rounded-full" onClick={onCreateBusiness}>
          Nova empresa
        </Button>
      ) : null}
      <ul className="divide-y divide-territory-border">
        {businessModules.map((business) => (
          <BusinessModuleRow
            key={business.businessId}
            business={business}
            billingEnabled={billingEnabled}
            onNavigate={onNavigate}
            onCopy={onCopy}
          />
        ))}
      </ul>
    </div>
  );
}

const QUIET_ACTION =
  "min-h-11 rounded-full bg-territory-raised px-4 text-base font-medium text-territory-ink hover:bg-territory-border";

function BusinessModuleRow({
  business,
  billingEnabled,
  onNavigate,
  onCopy,
}: {
  business: ProfileBusinessModuleSnapshot;
  billingEnabled: boolean;
  onNavigate: (url: string) => void;
  onCopy: (url: string, label: string) => void;
}) {
  const { publicUrl, shareUrl } = business;
  const place = [business.neighborhood, business.city].filter(Boolean).join(", ");
  const details = [
    business.category ? getBusinessCategoryLabel(business.category) : null,
    place || "Bairro não informado",
  ].filter(Boolean).join(" em ");

  return (
    <li className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <BusinessTile category={business.category} />
        <div className="min-w-0">
          <h2 className="break-words text-lg font-semibold leading-snug text-territory-ink">
            {business.name}
            {business.verified ? (
              <BadgeCheck
                className="ml-1 inline h-[1.125rem] w-[1.125rem] align-[-0.15em] text-territory-brand"
                role="img"
                aria-label="Empresa verificada"
              />
            ) : null}
          </h2>
          <p className="text-[0.9375rem] text-territory-muted">{details}</p>
          {billingEnabled ? (
            <p className="text-[0.9375rem] text-territory-muted">
              Plano {formatPlanLabel(business.subscription.planTier)}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          className="min-h-11 rounded-full px-5 text-base font-semibold"
          onClick={() => onNavigate(business.dashboardUrl)}
        >
          Gerenciar empresa
        </Button>
        {publicUrl ? (
          <Button variant="ghost" className={QUIET_ACTION} onClick={() => onNavigate(publicUrl)}>
            Ver página pública
          </Button>
        ) : (
          <span className="self-center text-[0.9375rem] text-territory-muted">
            Página pública ainda não disponível.
          </span>
        )}
        {billingEnabled ? (
          <Button
            variant="ghost"
            className={QUIET_ACTION}
            onClick={() => onNavigate(businessManagementRoutes.planos(business.businessId))}
          >
            Planos
          </Button>
        ) : null}
        {shareUrl ? (
          <Button variant="ghost" className={QUIET_ACTION} onClick={() => onCopy(shareUrl, "link da empresa")}>
            Copiar link
          </Button>
        ) : null}
      </div>
    </li>
  );
}
