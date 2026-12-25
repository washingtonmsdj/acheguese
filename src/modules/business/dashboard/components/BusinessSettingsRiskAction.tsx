import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BusinessService } from "@/core/business/services/BusinessService";
import { useDashboardAccess } from "@/core/business/hooks/useDashboardAccess";
import { useConfirmActionDialog } from "@/shared/hooks/useConfirmActionDialog";
import { useActiveBusinessDashboardContext } from "../businessDashboardContext";

export function BusinessSettingsRiskAction() {
  const { businessId, business } = useActiveBusinessDashboardContext();
  const { permissions, loading, error, checkedProfileId } = useDashboardAccess(
    business.profile_id,
  );
  const [busy, setBusy] = useState(false);
  const { confirm, ConfirmDialog } = useConfirmActionDialog();
  const queryClient = useQueryClient();
  const canDeactivate =
    !loading &&
    !error &&
    checkedProfileId === business.profile_id &&
    permissions.role === "owner" &&
    !["inactive", "deleted"].includes(business.status);

  async function deactivate() {
    if (!canDeactivate || busy) return;
    setBusy(true);
    try {
      if (
        !(await confirm({
          title: "Desativar empresa?",
          description: `A empresa ${business.name} será desativada e removida do catálogo público. Os registros são preservados, mas não existe reativação nesta tela.`,
          confirmLabel: "Desativar empresa",
          variant: "destructive",
        }))
      )
        return;
      await BusinessService.deleteBusiness(businessId);
      await queryClient.invalidateQueries({
        queryKey: ["business", businessId],
      });
      toast.success("Empresa desativada.");
    } catch {
      toast.error("Não foi possível desativar a empresa. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (!canDeactivate) return null;
  return (
    <section className="business-management-panel" aria-labelledby="business-risk-title">
      <h2 id="business-risk-title" className="biz-heading">Desativar</h2>
      <p className="biz-lead mt-1">
        A empresa sai da lista, da busca e do mapa. O cadastro continua guardado, mas não dá para
        reativar por aqui.
      </p>
      <button
        type="button"
        className="biz-link mt-2 !text-destructive"
        disabled={busy}
        onClick={() => void deactivate()}
      >
        {busy ? "Aguarde…" : "Desativar empresa"}
      </button>
      <ConfirmDialog />
    </section>
  );
}
