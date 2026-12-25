import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { ProfileMembersManager } from "@/core/profiles/components/ProfileMembersManager";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { getBusinessStatusPresentation } from "../presentation/businessStatusPresentation";
import { BusinessSettingsRiskAction } from "../components/BusinessSettingsRiskAction";

export default function BusinessSettingsPage() {
  const {
    businessId,
    business,
    publicUrl: resolvedPublicUrl,
  } = useActiveBusinessDashboardContext();
  const publicUrl = business.status === "active" ? resolvedPublicUrl : null;
  const status = getBusinessStatusPresentation(business.status);
  // O pendente tem dono: cópia iniciada na empresa A não trava o botão da B.
  const [copyingOwner, setCopyingOwner] = useState<{
    businessId: string;
  } | null>(null);
  const copying = copyingOwner?.businessId === businessId;
  const currentBusinessIdRef = useRef(businessId);
  currentBusinessIdRef.current = businessId;

  async function copyPublicLink() {
    if (!publicUrl || copying) return;
    const pending = { businessId };
    setCopyingOwner(pending);
    try {
      await navigator.clipboard.writeText(
        new URL(publicUrl, window.location.origin).href,
      );
      if (currentBusinessIdRef.current === pending.businessId) {
        toast.success("Link público copiado.");
      }
    } catch {
      if (currentBusinessIdRef.current === pending.businessId) {
        toast.error(
          "Não foi possível copiar. Selecione o link para copiá-lo manualmente.",
        );
      }
    } finally {
      setCopyingOwner((current) => (current === pending ? null : current));
    }
  }

  return (
    <div>
      <header className="biz-page-head">
        <div>
          <h1 className="business-management-title">Configurações da empresa</h1>
          <p className="biz-lead">O link para divulgar e quem pode mexer aqui.</p>
        </div>
      </header>

      <section className="business-management-panel" aria-labelledby="business-public-settings">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="business-public-settings" className="biz-heading">Página pública</h2>
          <span className="biz-status" data-tone={status.tone}>{status.label}</span>
        </div>
        <p className="biz-lead mt-1">
          {publicUrl
            ? "Mande este link no WhatsApp ou coloque no seu Instagram."
            : status.unavailablePublicMessage}
        </p>
        {publicUrl ? (
          <>
            <a href={publicUrl} className="mt-3 block break-all rounded-2xl bg-territory-raised px-4 py-3">
              {publicUrl}
            </a>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="biz-button" disabled={copying} onClick={() => void copyPublicLink()}>
                <Copy aria-hidden="true" /> Copiar link
              </button>
              <Link className="biz-button" data-quiet to={publicUrl}>Ver página pública</Link>
            </div>
          </>
        ) : null}
      </section>

      <section className="business-management-panel" aria-labelledby="business-settings-shortcuts">
        <h2 id="business-settings-shortcuts" className="biz-heading">Informações e contato</h2>
        <p className="biz-lead mt-1">Nome, categoria e contato ficam em Editar. O endereço tem uma tela só dele.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link className="biz-button" data-quiet to={businessManagementRoutes.edit(businessId)}>Editar dados</Link>
          <Link className="biz-button" data-quiet to={businessManagementRoutes.location(businessId)}>Editar localização</Link>
        </div>
      </section>

      <section className="business-management-panel" aria-label="Equipe e acessos">
        {business.profile_id ? (
          <ProfileMembersManager profileId={business.profile_id} profileType="business" />
        ) : (
          <p className="biz-hint">
            Ainda não dá para convidar pessoas: esta empresa não tem um perfil vinculado.
          </p>
        )}
      </section>
      <BusinessSettingsRiskAction />
    </div>
  );
}
