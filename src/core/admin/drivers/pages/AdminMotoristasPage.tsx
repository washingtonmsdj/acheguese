/**
 * AdminMotoristasPage
 *
 * Página de gestão de motoristas.
 * Moderação e presença operacional são authorities diferentes: o Admin pode
 * suspender/reativar/moderar, mas não pode forjar o estado online do motorista.
 */

import { useRef, useState } from "react";
import { Loader2, Shield } from "lucide-react";
import { useAdminGuard } from "@/core/admin/hooks/useAdminGuard";
import { AdminErrorState } from "@/core/admin/components/AdminErrorState";
import { RIDE_STATUS } from "@/shared/types/constants";
import {
  ConfirmationDialog,
  DriverReviewDialog,
  SuspensionHistoryDialog,
} from "../components/dialogs";
import { useDriverManagement } from "../hooks";
import { useToast } from "@/shared/hooks/use-toast";
import { logger } from "@/shared/utils/logger";
import {
  AdminMotoristasEmptySection,
  AdminMotoristasFiltersSection,
  AdminMotoristasHeaderSection,
  AdminMotoristasListSection,
  AdminMotoristasStatsSection,
  AdminMotoristasTabsSection,
} from "../sections";
import type {
  ConfirmDialogState,
  DriverRequest,
  FilterStatus,
  SuspensionHistoryEntry,
} from "../sections/types";
import { calculateDriverStats, filterDrivers } from "../utils";
import { AdminMotoristasLayout } from "./AdminMotoristasLayout";

export default function AdminMotoristasPage() {
  const { canModerate, isChecking } = useAdminGuard();
  const { toast } = useToast();

  const [filter, setFilter] = useState<FilterStatus>(RIDE_STATUS.PENDING);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("gestao");
  const [selectedDriver, setSelectedDriver] = useState<DriverRequest | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    open: false,
    title: "",
    description: "",
    action: () => {},
    variant: "default",
  });
  const [suspensionHistory, setSuspensionHistory] = useState<
    SuspensionHistoryEntry[]
  >([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  // Alvo comandado em voo: o ack so fecha o dialogo se ele ainda e o do alvo.
  const reviewTargetRef = useRef<string | null>(null);
  const confirmTargetRef = useRef<string | null>(null);

  const {
    drivers,
    loading,
    loadError,
    loadDrivers,
    processing,
    handleApprove,
    handleReject,
    handleSuspend,
    handleReactivate,
    loadSuspensionHistory,
  } = useDriverManagement(canModerate, isChecking);

  const stats = calculateDriverStats(drivers);
  const filteredDrivers = filterDrivers(drivers, filter, search);

  const handleReviewDriver = (driver: DriverRequest) => {
    if (processing) return;
    setSelectedDriver(driver);
    setRejectionReason("");
    setReviewOpen(true);
  };

  // Dialogo so fecha com ack do alvo comandado; sem ack, motivo/alvo ficam.
  const handleApproveDriver = async () => {
    if (!selectedDriver || processing) return;
    const target = selectedDriver;
    reviewTargetRef.current = target.profile_id;
    const ok = await handleApprove(target);
    if (ok && reviewTargetRef.current === target.profile_id) {
      setReviewOpen(false);
      setSelectedDriver(null);
      setRejectionReason("");
    }
  };

  const handleRejectDriver = async () => {
    if (!selectedDriver || processing) return;
    const target = selectedDriver;
    reviewTargetRef.current = target.profile_id;
    const ok = await handleReject(target, rejectionReason);
    if (ok && reviewTargetRef.current === target.profile_id) {
      setReviewOpen(false);
      setSelectedDriver(null);
      setRejectionReason("");
    }
  };

  const executeSuspend = async (driver: DriverRequest) => {
    if (processing) return;
    confirmTargetRef.current = driver.profile_id;
    // Motivo proprio da suspensao: nunca o rascunho de rejeicao de outro alvo.
    const ok = await handleSuspend(driver, "Suspenso pelo administrador");
    if (ok && confirmTargetRef.current === driver.profile_id) {
      setConfirmDialog((current) => ({ ...current, open: false }));
    }
  };

  const handleSuspendDriver = (driver: DriverRequest) => {
    if (processing) return;
    setConfirmDialog({
      open: true,
      title: "Suspender motorista",
      description: `Tem certeza que deseja suspender ${
        driver.name ?? "este motorista"
      }? Esta ação bloqueia a elegibilidade operacional; a presença online continua sendo estado físico do próprio motorista.`,
      variant: "destructive",
      action: () => void executeSuspend(driver),
    });
  };

  const executeReactivate = async (driver: DriverRequest) => {
    if (processing) return;
    confirmTargetRef.current = driver.profile_id;
    const ok = await handleReactivate(driver);
    if (ok && confirmTargetRef.current === driver.profile_id) {
      setConfirmDialog((current) => ({ ...current, open: false }));
    }
  };

  const handleReactivateDriver = (driver: DriverRequest) => {
    if (processing) return;
    setConfirmDialog({
      open: true,
      title: "Reativar motorista",
      description: `Tem certeza que deseja reativar ${
        driver.name ?? "este motorista"
      }? A reativação remove a suspensão, mas o motorista precisa entrar online por conta própria para receber ofertas.`,
      variant: "default",
      action: () => void executeReactivate(driver),
    });
  };

  const handleViewHistory = async (driverProfileId: string) => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    // Limpa antes: historico do motorista anterior nunca aparece como deste.
    setSuspensionHistory([]);
    try {
      const history = await loadSuspensionHistory(driverProfileId);
      setSuspensionHistory(history);
    } catch (error) {
      logger.error("AdminMotoristasPage.handleViewHistory", error as Error);
      setSuspensionHistory([]);
      toast({
        title: "Erro ao carregar historico",
        description: "Nao foi possivel carregar o historico de suspensoes.",
        variant: "destructive",
      });
    } finally {
      setHistoryLoading(false);
    }
  };

  const driverActions = {
    onReview: handleReviewDriver,
    onSuspend: handleSuspendDriver,
    onReactivate: handleReactivateDriver,
    onViewHistory: (driverProfileId: string) => void handleViewHistory(driverProfileId),
  };

  if (!isChecking && !canModerate) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
        <div className="max-w-sm text-center">
          <Shield
            className="mx-auto mb-4 h-16 w-16 text-destructive"
            aria-hidden="true"
          />
          <h1 className="mb-2 text-2xl font-bold">Acesso negado</h1>
          <p className="text-muted-foreground">
            Apenas administradores podem acessar esta página.
          </p>
        </div>
      </div>
    );
  }

  if (loading && drivers.length === 0 && !loadError) {
    return (
      <div className="flex items-center justify-center py-20" role="status">
        <Loader2
          className="h-6 w-6 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
        <span className="sr-only">Carregando gestão de motoristas</span>
      </div>
    );
  }

  return (
    <AdminMotoristasLayout>
      <AdminMotoristasHeaderSection />

      <AdminMotoristasTabsSection
        activeTab={activeTab}
        onTabChange={setActiveTab}
        drivers={drivers}
      >
        {loadError && drivers.length === 0 ? (
          // Erro de carga nao e fila vazia: sem stats zeradas nem
          // "nenhum motorista" sobre leitura que falhou.
          <AdminErrorState
            title="Erro ao carregar motoristas"
            description={loadError}
            onRetry={() => void loadDrivers()}
          />
        ) : (
          <>
            {loadError ? (
              <AdminErrorState
                title="Lista pode estar desatualizada"
                description="A recarga falhou; exibindo a ultima lista conhecida."
                onRetry={() => void loadDrivers()}
              />
            ) : null}

            <AdminMotoristasStatsSection stats={stats} />

            <AdminMotoristasFiltersSection
              filter={filter}
              onFilterChange={setFilter}
              search={search}
              onSearchChange={setSearch}
            />

            {filteredDrivers.length === 0 ? (
              <AdminMotoristasEmptySection filter={filter} />
            ) : (
              <AdminMotoristasListSection
                drivers={filteredDrivers}
                actions={driverActions}
              />
            )}
          </>
        )}
      </AdminMotoristasTabsSection>

      <DriverReviewDialog
        open={reviewOpen}
        onOpenChange={(open) => {
          if (!open && processing) return;
          setReviewOpen(open);
          if (!open) {
            reviewTargetRef.current = null;
            setSelectedDriver(null);
            setRejectionReason("");
          }
        }}
        driver={selectedDriver}
        rejectionReason={rejectionReason}
        onRejectionReasonChange={setRejectionReason}
        onApprove={() => void handleApproveDriver()}
        onReject={() => void handleRejectDriver()}
        processing={processing}
      />

      <ConfirmationDialog
        open={confirmDialog.open}
        onOpenChange={(open) => {
          if (!open && processing) return;
          if (!open) confirmTargetRef.current = null;
          setConfirmDialog((current) => ({ ...current, open }));
        }}
        title={confirmDialog.title}
        description={confirmDialog.description}
        onConfirm={confirmDialog.action}
        variant={confirmDialog.variant}
        processing={processing}
      />

      <SuspensionHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        history={suspensionHistory}
        loading={historyLoading}
      />
    </AdminMotoristasLayout>
  );
}
