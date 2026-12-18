/**
 * AdminCommunityAlerts - Gestao administrativa de alertas comunitarios
 *
 * SSOT: usa adminCommunityAlertsService.
 */

import React, { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { adminCommunityAlertsService } from "@/core/admin";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { Textarea } from "@/shared/components/ui/textarea";
import type { AlertCategory, AlertStatus } from "@/core/community/alerts";
import { AdminCommunityAlertsAnalytics } from "./community-alerts/AdminCommunityAlertsAnalytics";
import { AdminCommunityAlertsBlockedTerms } from "./community-alerts/AdminCommunityAlertsBlockedTerms";
import { AdminCommunityAlertsFilters } from "./community-alerts/AdminCommunityAlertsFilters";
import { AdminCommunityAlertsReviewList } from "./community-alerts/AdminCommunityAlertsReviewList";
import { AdminCommunityAlertsStats } from "./community-alerts/AdminCommunityAlertsStats";
import { AdminCommunityAlertsTable } from "./community-alerts/AdminCommunityAlertsTable";
import type { AlertAdminItem } from "./community-alerts/AdminCommunityAlerts.types";

// Servico devolve boolean honesto: false (0 linhas/RLS/erro) nao pode
// cair no onSuccess com toast de sucesso — vira erro da mutation.
async function ensureOk(ok: Promise<boolean>, message: string): Promise<void> {
  const result = await ok;
  if (result !== true) throw new Error(message);
}

function AlertsErrorState({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div className="space-y-3 rounded-lg border border-destructive/40 p-6 text-center">
      <p className="font-semibold text-destructive">Falha ao carregar {label}</p>
      <p className="text-sm text-muted-foreground">
        Isto nao significa que nao ha dados — a leitura falhou.
      </p>
      <Button variant="outline" onClick={onRetry}>
        Tentar novamente
      </Button>
    </div>
  );
}

export default function AdminCommunityAlerts() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("all");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AlertStatus | "">("");
  const [categoryFilter, setCategoryFilter] = useState<AlertCategory | "">("");
  const [selectedAlert, setSelectedAlert] = useState<AlertAdminItem | null>(null);
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const [removalReason, setRemovalReason] = useState("");
  const [newBlockedTerm, setNewBlockedTerm] = useState("");
  // Alvo comandado da remoção: o ack só fecha/limpa o diálogo desse alerta.
  const removeTargetRef = useRef<string | null>(null);

  const { data: stats, isError: statsError, refetch: refetchStats } = useQuery({
    queryKey: ["admin-community-alerts-stats"],
    queryFn: () => adminCommunityAlertsService.getStats(),
  });

  const { data: alertsData, isLoading, isError: alertsError, refetch: refetchAlerts } = useQuery({
    queryKey: ["admin-community-alerts", page, search, statusFilter, categoryFilter, activeTab],
    queryFn: () =>
      adminCommunityAlertsService.getAllAlerts({
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
        underReview: activeTab === "review" ? true : undefined,
      }),
  });

  const { data: reviewAlerts, isError: reviewError, refetch: refetchReview } = useQuery({
    queryKey: ["admin-community-alerts-review"],
    queryFn: () => adminCommunityAlertsService.getAlertsUnderReview(),
    enabled: activeTab === "review",
  });

  const { data: topReported, isError: topError, refetch: refetchTop } = useQuery({
    queryKey: ["admin-community-alerts-top-reported"],
    queryFn: () => adminCommunityAlertsService.getTopReportedAlerts(10),
    enabled: activeTab === "analytics",
  });

  const { data: categoryStats, isError: categoryError, refetch: refetchCategory } = useQuery({
    queryKey: ["admin-community-alerts-category-stats"],
    queryFn: () => adminCommunityAlertsService.getStatsByCategory(),
    enabled: activeTab === "analytics",
  });

  const { data: blockedTerms, isError: blockedError, refetch: refetchBlocked } = useQuery({
    queryKey: ["admin-community-alerts-blocked-terms"],
    queryFn: () => adminCommunityAlertsService.getBlockedTerms(),
    enabled: activeTab === "blocked-terms",
  });

  const removeMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      ensureOk(adminCommunityAlertsService.removeAlert(id, reason), "remove_failed"),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts"] });
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts-stats"] });
      toast.success("Alerta removido com sucesso");
      if (removeTargetRef.current === variables.id) {
        removeTargetRef.current = null;
        setShowRemoveDialog(false);
        setSelectedAlert(null);
        setRemovalReason("");
      }
    },
    onError: () => {
      toast.error("Erro ao remover alerta");
    },
  });

  const clearReviewMutation = useMutation({
    mutationFn: (id: string) =>
      ensureOk(adminCommunityAlertsService.clearUnderReview(id), "clear_review_failed"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts"] });
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts-review"] });
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts-stats"] });
      toast.success("Alerta aprovado");
    },
    onError: () => {
      toast.error("Erro ao aprovar alerta");
    },
  });

  const endAlertMutation = useMutation({
    mutationFn: (id: string) =>
      ensureOk(adminCommunityAlertsService.endAlert(id), "end_failed"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts"] });
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts-stats"] });
      toast.success("Alerta encerrado");
    },
    onError: () => {
      toast.error("Erro ao encerrar alerta");
    },
  });

  const addBlockedTermMutation = useMutation({
    mutationFn: (term: string) =>
      ensureOk(adminCommunityAlertsService.addBlockedTerm(term), "add_term_failed"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts-blocked-terms"] });
      toast.success("Termo bloqueado adicionado");
      setNewBlockedTerm("");
    },
    onError: () => {
      toast.error("Erro ao adicionar termo bloqueado");
    },
  });

  const removeBlockedTermMutation = useMutation({
    mutationFn: (termId: string) =>
      ensureOk(adminCommunityAlertsService.removeBlockedTerm(termId), "remove_term_failed"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts-blocked-terms"] });
      toast.success("Termo bloqueado removido");
    },
    onError: () => {
      toast.error("Erro ao remover termo bloqueado");
    },
  });

  const toggleBlockedTermMutation = useMutation({
    mutationFn: ({ termId, isActive }: { termId: string; isActive: boolean }) =>
      ensureOk(
        adminCommunityAlertsService.toggleBlockedTerm(termId, isActive),
        "toggle_term_failed",
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-community-alerts-blocked-terms"] });
      toast.success("Status do termo atualizado");
    },
    onError: () => {
      toast.error("Erro ao atualizar termo");
    },
  });

  // Moderação é voo único: remover/aprovar/encerrar não correm em paralelo
  // nem trocam de alvo antes do ack.
  const isModerationPending =
    removeMutation.isPending || clearReviewMutation.isPending || endAlertMutation.isPending;

  const openRemoveDialog = (alert: AlertAdminItem) => {
    if (isModerationPending) return;
    setSelectedAlert(alert);
    setRemovalReason("");
    setShowRemoveDialog(true);
  };

  const closeRemoveDialog = () => {
    if (removeMutation.isPending) return;
    setShowRemoveDialog(false);
    setSelectedAlert(null);
    setRemovalReason("");
  };

  const handleRemoveAlert = () => {
    if (isModerationPending) return;
    if (!selectedAlert || !removalReason.trim()) {
      toast.error("Informe o motivo da remocao");
      return;
    }
    removeTargetRef.current = selectedAlert.id;
    removeMutation.mutate({ id: selectedAlert.id, reason: removalReason });
  };

  const handleClearReview = (alertId: string) => {
    if (isModerationPending) return;
    clearReviewMutation.mutate(alertId);
  };

  const handleEndAlert = (alertId: string) => {
    if (isModerationPending) return;
    endAlertMutation.mutate(alertId);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-3xl font-bold">
          <AlertTriangle className="h-8 w-8" />
          Gestao de Alertas Comunitarios
        </h1>
        <p className="mt-1 text-muted-foreground">
          Gerencie alertas, moderacao e termos bloqueados
        </p>
      </div>

      {statsError ? (
        <AlertsErrorState label="as estatisticas de alertas" onRetry={() => void refetchStats()} />
      ) : (
        <AdminCommunityAlertsStats stats={stats} />
      )}

      <Tabs
        value={activeTab}
        onValueChange={(tab) => {
          setActiveTab(tab);
          setPage(1);
        }}
      >
        <TabsList>
          <TabsTrigger value="all">Todos os Alertas</TabsTrigger>
          <TabsTrigger value="review">
            Sob Revisao
            {stats?.underReview ? (
              <Badge variant="destructive" className="ml-2">
                {stats.underReview}
              </Badge>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="blocked-terms">Termos Bloqueados</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="space-y-4">
          <AdminCommunityAlertsFilters
            search={search}
            statusFilter={statusFilter}
            categoryFilter={categoryFilter}
            onSearchChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            onStatusFilterChange={(value) => {
              setStatusFilter(value);
              setPage(1);
            }}
            onCategoryFilterChange={(value) => {
              setCategoryFilter(value);
              setPage(1);
            }}
          />
          {alertsError ? (
            <AlertsErrorState label="os alertas" onRetry={() => void refetchAlerts()} />
          ) : (
          <AdminCommunityAlertsTable
            alertsData={alertsData}
            isLoading={isLoading}
            page={page}
            isModerationPending={isModerationPending}
            onPageChange={setPage}
            onClearReview={handleClearReview}
            onEndAlert={handleEndAlert}
            onOpenRemoveDialog={openRemoveDialog}
          />
          )}
        </TabsContent>

        <TabsContent value="review" className="space-y-4">
          {reviewError ? (
            <AlertsErrorState label="a fila de revisao" onRetry={() => void refetchReview()} />
          ) : (
          <AdminCommunityAlertsReviewList
            reviewAlerts={reviewAlerts}
            isModerationPending={isModerationPending}
            onClearReview={handleClearReview}
            onOpenRemoveDialog={openRemoveDialog}
          />
          )}
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          {topError || categoryError ? (
            <AlertsErrorState
              label="o analytics de alertas"
              onRetry={() => {
                void refetchTop();
                void refetchCategory();
              }}
            />
          ) : (
            <AdminCommunityAlertsAnalytics
              topReported={topReported}
              categoryStats={categoryStats}
            />
          )}
        </TabsContent>

        <TabsContent value="blocked-terms" className="space-y-4">
          {blockedError ? (
            <AlertsErrorState label="os termos bloqueados" onRetry={() => void refetchBlocked()} />
          ) : (
          <AdminCommunityAlertsBlockedTerms
            blockedTerms={blockedTerms}
            newBlockedTerm={newBlockedTerm}
            isAdding={addBlockedTermMutation.isPending}
            isRemoving={removeBlockedTermMutation.isPending}
            isToggling={toggleBlockedTermMutation.isPending}
            onNewBlockedTermChange={setNewBlockedTerm}
            onAddBlockedTerm={() => {
              if (newBlockedTerm.trim()) addBlockedTermMutation.mutate(newBlockedTerm);
            }}
            onRemoveBlockedTerm={(termId) => removeBlockedTermMutation.mutate(termId)}
            onToggleBlockedTerm={(termId, isActive) =>
              toggleBlockedTermMutation.mutate({ termId, isActive })
            }
          />
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={showRemoveDialog} onOpenChange={(open) => { if (!open) closeRemoveDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover Alerta</DialogTitle>
            <DialogDescription>
              Informe o motivo da remocao. Esta acao nao pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Textarea
              placeholder="Motivo da remocao..."
              value={removalReason}
              disabled={removeMutation.isPending}
              onChange={(event) => setRemovalReason(event.target.value)}
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={removeMutation.isPending} onClick={closeRemoveDialog}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleRemoveAlert}
              disabled={removeMutation.isPending || !removalReason.trim()}
            >
              Remover Alerta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
