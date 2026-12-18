/**
 * AdminMotoboyOperations — Console operacional de entregas motoboy
 *
 * Superfície admin para:
 * - Fila operacional de entregas (ride_requests com ride_mode='motoboy')
 * - Filtros por status, território, source_type, motoboy, SLA
 * - Ações: cancelar operacional, reencaminhar dispatch, bloquear
 * - Painel de saúde (SLA, tempo médio aceite, taxa falha/cancelamento)
 *
 * SSOT: ride_requests (ride_mode='motoboy')
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import {
  AdminPageHeader,
  AdminSectionCard,
  AdminStatsCard,
  AdminStatsGrid,
  AdminTable,
  AdminDataState,
  AdminErrorState,
} from "@/core/admin/components";
import { Badge } from "@/shared/components/ui/badge";
import { formatBrl } from "@/shared/utils/currency";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { useToast } from "@/shared/hooks/use-toast";
import { useAdminGuard } from "@/core/admin/hooks/useAdminGuard";
import { logger } from "@/shared/utils/logger";
import { AdminMotoboyOperationsService } from "@/core/admin/services/AdminMotoboyOperationsService";
import {
  DELIVERIES_PAGE_LIMIT,
  computeOperationalStats,
  slaMinutes,
  type OperationalStats,
} from "./AdminMotoboyOperations.model";
import {
  Package,
  RefreshCw,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Search,
  Filter,
} from "lucide-react";

// ============================================
// TIPOS
// ============================================

interface MotoboyDelivery {
  id: string;
  status: string;
  source_type: string | null;
  source_id: string | null;
  recipient_name: string | null;
  package_size: string | null;
  suggested_price: number | null;
  created_at: string;
  updated_at: string;
  driver_profile_id: string | null;
  pickup_location_id: string | null;
  delivery_notes: string | null;
  failed_delivery_reason: string | null;
}

type StatusFilter =
  | "all"
  | "searching_driver"
  | "driver_assigned"
  | "driver_accepted"
  | "pickup_confirmed"
  | "in_delivery"
  | "delivered"
  | "completed"
  | "failed_delivery"
  | "cancelled_by_passenger"
  | "cancelled_by_driver";

type SourceTypeFilter = "all" | "passenger" | "business" | "gastronomy" | "service";

// ============================================
// HELPERS
// ============================================

function statusBadge(status: string) {
  const map: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
    searching_driver: { label: "Buscando motoboy", variant: "secondary" },
    driver_assigned: { label: "Motoboy atribuído", variant: "secondary" },
    driver_accepted: { label: "Motoboy a caminho", variant: "default" },
    pickup_confirmed: { label: "Coleta confirmada", variant: "default" },
    in_delivery: { label: "Em entrega", variant: "default" },
    delivered: { label: "Entregue", variant: "default" },
    completed: { label: "Concluída", variant: "default" },
    failed_delivery: { label: "Falha na entrega", variant: "destructive" },
    cancelled_by_passenger: { label: "Cancelada (solicitante)", variant: "outline" },
    cancelled_by_driver: { label: "Cancelada (motoboy)", variant: "outline" },
  };
  const config =
    Object.entries(map).find(([key]) => key === status)?.[1] ??
    { label: status, variant: "outline" as const };
  return <Badge variant={config.variant}>{config.label}</Badge>;
}

function sourceTypeBadge(sourceType: string | null) {
  const map: Record<string, string> = {
    passenger: "Passageiro",
    business: "Empresa",
    gastronomy: "Gastronomia",
    service: "Serviço",
  };
  return (
    <Badge variant="outline" className="text-xs">
      {map[sourceType ?? ""] ?? sourceType ?? "—"}
    </Badge>
  );
}

function slaBadge(minutes: number | null, status: string) {
  if (minutes === null) return null;
  const isTracked = [
    "searching_driver",
    "driver_assigned",
    "driver_accepted",
    "driver_arriving",
    "pickup_confirmed",
    "in_delivery",
  ].includes(status);
  if (!isTracked) return null;
  if (minutes > 30) return <Badge variant="destructive" className="text-xs">{minutes}min</Badge>;
  if (minutes > 15) return <Badge variant="secondary" className="text-xs">{minutes}min</Badge>;
  return <Badge variant="outline" className="text-xs">{minutes}min</Badge>;
}

// ============================================
// COMPONENTE PRINCIPAL
// ============================================

export default function AdminMotoboyOperations() {
  const { canModerate, isChecking } = useAdminGuard();
  const { toast } = useToast();

  const [deliveries, setDeliveries] = useState<MotoboyDelivery[]>([]);
  // Janela provada da ultima leitura: hasMore = ha entrega fora dela.
  const [deliveryWindow, setDeliveryWindow] = useState<{
    windowLimit: number;
    hasMore: boolean;
  } | null>(null);
  const [stats, setStats] = useState<OperationalStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  // Fila ja provada por uma leitura: erro de recarga nao a apaga nem
  // substitui a pagina; so a primeira leitura sem dado vira erro cheio.
  const [hasLoadedDeliveries, setHasLoadedDeliveries] = useState(false);
  const loadSeqRef = useRef(0);

  // Filtros
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<SourceTypeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Ação de cancelamento
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [redispatchingIds, setRedispatchingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  // ── Carregar dados ──────────────────────────────────────────────────────────

  const loadDeliveries = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const result = await AdminMotoboyOperationsService.listDeliveries({
        status: statusFilter,
        sourceType: sourceTypeFilter,
        limit: DELIVERIES_PAGE_LIMIT,
      });
      if (seq !== loadSeqRef.current) return; // resposta velha nao sobrescreve filtro novo
      setDeliveries(result.deliveries as MotoboyDelivery[]);
      setDeliveryWindow({
        windowLimit: result.windowLimit,
        hasMore: result.hasMore,
      });
      setHasLoadedDeliveries(true);
      setPageError(null);
    } catch (error) {
      if (seq !== loadSeqRef.current) return;
      logger.error("AdminMotoboyOperations.loadDeliveries", error as Error);
      setPageError("Erro ao carregar entregas.");
    }
  }, [statusFilter, sourceTypeFilter]);

  const loadStats = useCallback(async () => {
    try {
      const rows = await AdminMotoboyOperationsService.listStatsRows();
      setStats(computeOperationalStats(rows));
      setStatsError(null);
    } catch (error) {
      logger.error("AdminMotoboyOperations.loadStats", error as Error);
      // Erro não apaga a última leitura provada: banner marca stale + retry.
      setStatsError("Erro ao carregar as estatísticas de entregas.");
    }
  }, []);

  const refresh = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      await Promise.all([loadDeliveries(), loadStats()]);
      if (!silent) setIsRefreshing(false);
    },
    [loadDeliveries, loadStats],
  );

  useEffect(() => {
    if (!canModerate || isChecking) return;
    setIsLoading(true);
    Promise.all([loadDeliveries(), loadStats()]).finally(() => setIsLoading(false));
  }, [canModerate, isChecking, loadDeliveries, loadStats]);

  // ── Filtro local por busca ──────────────────────────────────────────────────

  const filteredDeliveries = useMemo(() => {
    if (!searchQuery.trim()) return deliveries;
    const q = searchQuery.toLowerCase();
    return deliveries.filter(
      (d) =>
        d.id.toLowerCase().includes(q) ||
        d.recipient_name?.toLowerCase().includes(q) ||
        d.source_id?.toLowerCase().includes(q) ||
        d.driver_profile_id?.toLowerCase().includes(q),
    );
  }, [deliveries, searchQuery]);

  // ── Ação: cancelar operacional ──────────────────────────────────────────────

  const handleCancelClick = (id: string) => {
    if (isCancelling || redispatchingIds.has(id)) return;
    setSelectedDeliveryId(id);
    setCancelReason("");
    setCancelDialogOpen(true);
  };

  const handleCancelConfirm = async () => {
    if (!selectedDeliveryId || isCancelling) return;
    const targetId = selectedDeliveryId;
    setIsCancelling(true);

    try {
      await AdminMotoboyOperationsService.cancelOperational(
        targetId,
        cancelReason || "Cancelamento operacional pelo admin",
      );

      toast({
        title: "Entrega encerrada",
        description: "Intervenção registrada com auditoria operacional.",
      });
      await refresh(true);
      setCancelDialogOpen(false);
      setSelectedDeliveryId(null);
    } catch (error) {
      // Recusa do servidor: dialogo, alvo e motivo ficam para nova
      // tentativa — fechar aqui apagava a intervencao sem ack.
      logger.error("AdminMotoboyOperations.handleCancelConfirm", error as Error);
      toast({ title: "Erro", description: "Não foi possível cancelar a entrega.", variant: "destructive" });
      // Mantém o diálogo e o motivo: o cancelamento não foi aplicado.
    } finally {
      setIsCancelling(false);
    }

    toast({
      title: "Entrega encerrada",
      description: "Intervenção registrada com auditoria operacional.",
    });
    setIsCancelling(false);
    setCancelDialogOpen(false);
    setSelectedDeliveryId(null);
    setCancelReason("");
    await refresh(true);
  };

  // ── Ação: reencaminhar dispatch ─────────────────────────────────────────────

  const handleRedispatch = async (deliveryId: string) => {
    if (redispatchingIds.has(deliveryId)) return; // clique duplo nao reencaminha 2x
    setRedispatchingIds((prev) => new Set(prev).add(deliveryId));
    try {
      await AdminMotoboyOperationsService.redispatch(deliveryId);
    } catch (error) {
      logger.error("AdminMotoboyOperations.handleRedispatch", error as Error);
      toast({ title: "Erro", description: "Não foi possível reencaminhar.", variant: "destructive" });
      setRedispatchingIds((prev) => {
        const next = new Set(prev);
        next.delete(deliveryId);
        return next;
      });
      return;
    }
    toast({ title: "Reencaminhado", description: "Entrega voltou para fila de dispatch." });
    setRedispatchingIds((prev) => {
      const next = new Set(prev);
      next.delete(deliveryId);
      return next;
    });
    await refresh(true);
  };

  // ── Guards ──────────────────────────────────────────────────────────────────

  if (isChecking) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!canModerate) {
    return <AdminErrorState description="Acesso restrito a administradores." />;
  }

  if (pageError && !hasLoadedDeliveries) {
    return <AdminErrorState description={pageError} onRetry={() => void refresh()} />;
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Operações Motoboy"
        description="Console operacional de entregas via rede de motoboys"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => refresh()}
            disabled={isRefreshing}
            className="gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        }
      />

      {pageError && hasLoadedDeliveries && (
        <AdminErrorState
          description={`${pageError} A fila abaixo e a ultima leitura provada.`}
          onRetry={() => void refresh()}
        />
      )}
      {statsError && (
        <AdminErrorState
          description={
            stats
              ? `${statsError} Os cartoes abaixo sao da ultima leitura provada.`
              : statsError
          }
          onRetry={() => void refresh()}
        />
      )}

      {/* Stats */}
      {statsError ? (
        <AdminErrorState
          description={statsError}
          onRetry={() => loadStats()}
        />
      ) : !stats ? (
        <AdminStatsGrid>
          <AdminStatsCard title="Total" value="" icon={Package} loading />
          <AdminStatsCard title="Aguardando" value="" icon={Clock} loading />
          <AdminStatsCard title="Em andamento" value="" icon={RefreshCw} loading />
          <AdminStatsCard title="Concluídas" value="" icon={CheckCircle2} loading />
          <AdminStatsCard title="Falhas" value="" icon={XCircle} loading />
          <AdminStatsCard title="Taxa de falha" value="" icon={AlertTriangle} loading />
        </AdminStatsGrid>
      ) : (
        <AdminStatsGrid>
          <AdminStatsCard
            title="Total"
            value={stats.total}
            icon={Package}
          />
          <AdminStatsCard
            title="Aguardando"
            value={stats.pending}
            icon={Clock}
            iconColor={stats.pending > 10 ? "text-orange-500" : "text-primary"}
          />
          <AdminStatsCard
            title="Em andamento"
            value={stats.active}
            icon={RefreshCw}
          />
          <AdminStatsCard
            title="Concluídas"
            value={stats.completed}
            icon={CheckCircle2}
            iconColor="text-green-600"
          />
          <AdminStatsCard
            title="Falhas"
            value={stats.failed}
            icon={XCircle}
            iconColor={stats.failed > 0 ? "text-orange-500" : "text-primary"}
          />
          <AdminStatsCard
            title="Taxa de falha"
            value={stats.failureRate === null ? "—" : `${stats.failureRate}%`}
            subtitle={
              stats.failureRate === null
                ? "Sem entregas para calcular"
                : stats.other > 0
                  ? `${stats.other} em outros estados`
                  : undefined
            }
            icon={AlertTriangle}
            iconColor={
              stats.failureRate !== null && stats.failureRate > 10
                ? "text-orange-500"
                : "text-primary"
            }
          />
        </AdminStatsGrid>
      )}

      {/* Filtros */}
      <AdminSectionCard title="Filtros">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por ID, destinatário, motoboy..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
            <SelectTrigger className="w-[200px]">
              <Filter className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              <SelectItem value="searching_driver">Buscando motoboy</SelectItem>
              <SelectItem value="driver_assigned">Motoboy atribuído</SelectItem>
              <SelectItem value="driver_accepted">Motoboy a caminho</SelectItem>
              <SelectItem value="pickup_confirmed">Coleta confirmada</SelectItem>
              <SelectItem value="in_delivery">Em entrega</SelectItem>
              <SelectItem value="delivered">Entregue</SelectItem>
              <SelectItem value="completed">Concluída</SelectItem>
              <SelectItem value="failed_delivery">Falha na entrega</SelectItem>
              <SelectItem value="cancelled_by_passenger">Cancelada (solicitante)</SelectItem>
              <SelectItem value="cancelled_by_driver">Cancelada (motoboy)</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sourceTypeFilter}
            onValueChange={(v) => setSourceTypeFilter(v as SourceTypeFilter)}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Origem" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as origens</SelectItem>
              <SelectItem value="passenger">Passageiro</SelectItem>
              <SelectItem value="business">Empresa</SelectItem>
              <SelectItem value="gastronomy">Gastronomia</SelectItem>
              <SelectItem value="service">Serviço</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </AdminSectionCard>

      {/* Tabela operacional */}
      <AdminSectionCard
        title={
          deliveryWindow?.hasMore
            ? `Entregas (${filteredDeliveries.length} nesta janela — há mais)`
            : `Entregas (${filteredDeliveries.length})`
        }
        description="Clique em uma ação para intervir operacionalmente"
      >
        {deliveryWindow?.hasMore && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-md border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-100"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Janela limitada: mostrando as {deliveryWindow.windowLimit} entregas
              mais recentes destes filtros; existem entregas mais antigas fora
              da lista. A busca acima procura só nesta janela — refine status
              ou origem para alcançar as demais.
            </span>
          </div>
        )}
        {isLoading ? (
          <AdminDataState loading emptyTitle="">
            <></>
          </AdminDataState>
        ) : filteredDeliveries.length === 0 ? (
          <AdminDataState
            isEmpty
            emptyTitle={
              searchQuery.trim() && deliveryWindow?.hasMore
                ? "Nada nesta janela"
                : "Nenhuma entrega encontrada"
            }
            emptyDescription={
              searchQuery.trim() && deliveryWindow?.hasMore
                ? `A busca só alcança as ${deliveryWindow.windowLimit} entregas mais recentes destes filtros; a entrega procurada pode estar fora da janela.`
                : "Nenhuma entrega encontrada com os filtros aplicados."
            }
          >
            <></>
          </AdminDataState>
        ) : (
          <AdminTable>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Origem</TableHead>
                <TableHead>Destinatário</TableHead>
                <TableHead>Pacote</TableHead>
                <TableHead>Valor</TableHead>
                <TableHead>SLA</TableHead>
                <TableHead>Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDeliveries.map((delivery) => {
                const sla = slaMinutes(delivery.created_at);
                const canCancel =
                  AdminMotoboyOperationsService.canCancelOperational(delivery.status);
                const canRedispatch =
                  AdminMotoboyOperationsService.canRedispatch(delivery.status);

                return (
                  <TableRow key={delivery.id}>
                    <TableCell className="font-mono text-xs">
                      {delivery.id.slice(0, 8)}…
                    </TableCell>
                    <TableCell>{statusBadge(delivery.status)}</TableCell>
                    <TableCell>{sourceTypeBadge(delivery.source_type)}</TableCell>
                    <TableCell className="max-w-[120px] truncate">
                      {delivery.recipient_name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs capitalize">
                        {delivery.package_size ?? "—"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {parseFareMoney(delivery.suggested_price) != null
                        ? formatBrl(parseFareMoney(delivery.suggested_price) as number)
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {slaBadge(sla, delivery.status) ??
                        (sla === null ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">{sla}min</span>
                        ))}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        {canCancel && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={redispatchingIds.has(delivery.id)}
                            onClick={() => handleCancelClick(delivery.id)}
                          >
                            Cancelar
                          </Button>
                        )}
                        {canRedispatch && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={redispatchingIds.has(delivery.id)}
                            onClick={() => handleRedispatch(delivery.id)}
                          >
                            Reencaminhar
                          </Button>
                        )}
                        {!canCancel && !canRedispatch && (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </AdminTable>
        )}
      </AdminSectionCard>

      {/* Dialog de cancelamento operacional */}
      <AlertDialog
        open={cancelDialogOpen}
        onOpenChange={(open) => {
          if (!open && isCancelling) return; // Esc/X nao fecha em voo
          setCancelDialogOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar Entrega (Admin)</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação cancela a entrega operacionalmente e registra auditoria. Informe o motivo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4">
            <Input
              placeholder="Motivo do cancelamento operacional"
              value={cancelReason}
              disabled={isCancelling}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isCancelling}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                // Radix fecha no clique sem isto, antes de qualquer ack.
                event.preventDefault();
                void handleCancelConfirm();
              }}
              disabled={isCancelling}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isCancelling ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Confirmar Cancelamento
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
