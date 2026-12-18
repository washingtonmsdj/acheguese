import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { toast } from "sonner";
import { BusinessService } from "@/core/business/services/BusinessService";
import { useDashboardAccess } from "@/core/business/hooks/useDashboardAccess";
import { Button } from "@/shared/components/ui/button";
import { useConfirmActionDialog } from "@/shared/hooks/useConfirmActionDialog";
import { useActiveBusinessDashboardContext } from "../businessDashboardContext";

export function BusinessSettingsRiskAction() {
  const { businessId, business } = useActiveBusinessDashboardContext();
  const { permissions, loading, error, checkedProfileId, refetch } =
    useDashboardAccess(business.profile_id);
  // Ocupação com dono: desativar a empresa A não bloqueia nem rotula a B.
  const [busyBusinessIds, setBusyBusinessIds] = useState<string[]>([]);
  const { confirm, ConfirmDialog } = useConfirmActionDialog();
  const queryClient = useQueryClient();
  // A shell troca de empresa sem remontar esta tela: a confirmação aberta
  // para a empresa A não pode executar sobre a tela da B.
  const currentBusinessIdRef = useRef(businessId);
  currentBusinessIdRef.current = businessId;
  const alreadyDeactivated = ["inactive", "deleted"].includes(business.status);
  const accessCheckedForCurrent =
    !loading && checkedProfileId === business.profile_id;
  const canDeactivate =
    accessCheckedForCurrent &&
    !error &&
    permissions.role === "owner" &&
    !alreadyDeactivated;
  const busy = busyBusinessIds.includes(businessId);

  async function deactivate() {
    if (!canDeactivate || busy) return;
    const targetBusinessId = businessId;
    const targetBusinessName = business.name;
    setBusyBusinessIds((ids) => [...ids, targetBusinessId]);
    try {
      if (
        !(await confirm({
          title: "Desativar empresa?",
          description: `A empresa ${targetBusinessName} será desativada e removida do catálogo público. Os registros são preservados, mas não existe reativação nesta tela.`,
          confirmLabel: "Desativar empresa",
          variant: "destructive",
        }))
      )
        return;
      if (currentBusinessIdRef.current !== targetBusinessId) {
        toast.error(
          `A empresa em exibição mudou; ${targetBusinessName} não foi desativada.`,
        );
        return;
      }
      await BusinessService.deleteBusiness(targetBusinessId);
      await queryClient.invalidateQueries({
        queryKey: ["business", targetBusinessId],
      });
      // Sucesso da A não anuncia na tela da B (troca durante a escrita).
      if (currentBusinessIdRef.current === targetBusinessId) {
        toast.success(`Empresa ${targetBusinessName} desativada.`);
      }
    } catch {
      if (currentBusinessIdRef.current === targetBusinessId) {
        toast.error(
          `Não foi possível desativar ${targetBusinessName}. Tente novamente.`,
        );
      }
    } finally {
      setBusyBusinessIds((ids) => ids.filter((id) => id !== targetBusinessId));
    }
  }

  // Erro ao verificar a permissão não é "sem área de risco": fail-closed
  // (nenhum botão de desativar) com o erro visível e retry explícito.
  if (accessCheckedForCurrent && error && !alreadyDeactivated) {
    return (
      <section
        className="business-management-panel border-destructive/30"
        aria-labelledby="business-risk-title"
      >
        <h2
          id="business-risk-title"
          className="flex items-center gap-2 font-semibold"
        >
          <CircleAlert
            className="h-5 w-5 text-destructive"
            aria-hidden="true"
          />
          Área de risco
        </h2>
        <p
          role="alert"
          className="mt-2 text-sm leading-5 text-muted-foreground"
        >
          Não foi possível verificar sua permissão para desativar esta empresa.
          Nenhuma ação foi liberada.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-4 min-h-11"
          onClick={() => void refetch()}
        >
          Tentar novamente
        </Button>
      </section>
    );
  }

  if (!canDeactivate) return null;
  return (
    <section
      className="business-management-panel border-destructive/30"
      aria-labelledby="business-risk-title"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2
            id="business-risk-title"
            className="flex items-center gap-2 font-semibold"
          >
            <CircleAlert
              className="h-5 w-5 text-destructive"
              aria-hidden="true"
            />
            Área de risco
          </h2>
          <p className="mt-2 text-sm leading-5 text-muted-foreground">
            Desativar remove a empresa do catálogo público. Os registros são
            preservados, mas não existe reativação nesta tela.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={busy}
          onClick={() => void deactivate()}
        >
          {busy ? "Aguarde…" : "Desativar empresa"}
        </Button>
      </div>
      <ConfirmDialog />
    </section>
  );
}
