/* eslint-disable react-hooks/exhaustive-deps */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  isAdminPanelEnabled,
  isAdminScopePolicyEnabled,
  isAdminSurfaceEnabled,
  type AdminScopePolicy,
  type AdminSurfaceKey,
} from "@/shared/config/adminSurfaceScope";
import {
  AlertCircle,
  ArrowRight,
  Car,
  CheckCircle2,
  Database,
  Loader2,
  RefreshCw,
  Settings2,
  Shield,
} from "lucide-react";
import {
  AdminDataState,
  AdminErrorState,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatsCard,
  AdminStatsGrid,
  AdminTable,
} from "@/core/admin/components";
import { useLocationContext } from "@/core/location";
import { mobilityRolloutService } from "@/core/mobility/services/runtime";
import { RolloutSource } from "@/core/rollout/types";
import {
  deriveMobilityControls,
  summarizeOperationalTables,
  type MobilityControlsState,
} from "./AdminOperacoes.model";
import { AdminAccessDenied } from "@/modules/admin/components/AdminAccessDenied";
import { AdminPanelGate } from "@/modules/admin/components/AdminPanelGate";
import { resolveAdminNavPath } from "@/modules/admin/config/adminNavigation.config";
import { useAdminGuard } from "@/core/admin/hooks/useAdminGuard";
import {
  operationalDiagnosticsService,
  type OperationalTable,
  type OperationalTableResult,
} from "@/modules/admin/services";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { useToast } from "@/shared/hooks/use-toast";
import {
  isMobilityBaselineUsable,
  saveChangedMobilityControls,
  type LoadedMobilityControls,
} from "./adminOperacoesMobilitySave";
import { logger } from "@/shared/utils/logger";

/**
 * Diagnóstico com escopo por tabela: tabela de módulo pausado não é
 * obrigatória nem entra na contagem — a prontidão do admin não fica refém
 * de módulo fora do lifecycle. O escopo deriva do mesmo registry SSOT.
 */
const RUNTIME_CHECK_TABLES: (OperationalTable & { scope: AdminScopePolicy })[] = [
  {
    table: "module_rollouts",
    label: "Rollout de módulos",
    required: true,
    scope: { kind: "platform" },
  },
  {
    table: "locations",
    label: "Hierarquia territorial",
    required: true,
    scope: { kind: "capability", capability: "location" },
  },
  {
    table: "driver_profiles",
    label: "Cadastros de motoristas",
    required: true,
    scope: { kind: "product", module: "mobility" },
  },
  {
    table: "driver_data",
    label: "Status operacional de motoristas",
    required: true,
    scope: { kind: "product", module: "mobility" },
  },
  {
    table: "ride_requests",
    label: "Corridas e entregas",
    required: true,
    scope: { kind: "product", module: "mobility" },
  },
  {
    table: "ride_reports",
    label: "Reports de corrida",
    required: true,
    scope: { kind: "product", module: "mobility" },
  },
  {
    table: "driver_moderation_events",
    label: "Histórico de moderação de motoristas",
    required: true,
    scope: { kind: "product", module: "mobility" },
  },
  {
    table: "pickup_points",
    label: "Pontos de embarque",
    required: false,
    scope: { kind: "product", module: "mobility" },
  },
  {
    table: "pricing_rules",
    label: "Regras de pricing",
    required: false,
    scope: { kind: "product", module: "mobility" },
  },
];

const VISIBLE_CHECK_TABLES: OperationalTable[] = RUNTIME_CHECK_TABLES.filter(
  (definition) => isAdminScopePolicyEnabled(definition.scope),
).map(({ table, label, required }) => ({ table, label, required }));

/**
 * Ferramentas declaram a superfície dona; o path resolve da nav SSOT e
 * superfície pausada some da lista (sem link morto para rota suprimida).
 */
const QUICK_TOOLS: { label: string; surface: AdminSurfaceKey }[] = [
  { label: "Gestão de Motoristas", surface: "motoristas" },
  { label: "Operações Motoboy", surface: "motoboy-operacoes" },
  { label: "Identidade", surface: "identidade" },
  { label: "Mapa", surface: "mapa" },
  { label: "Pricing", surface: "pricing" },
  { label: "Territórios", surface: "territory-management" },
  { label: "Locations", surface: "locations" },
  { label: "Notificações", surface: "notifications" },
  { label: "Verificações", surface: "verificacoes" },
  { label: "Roles e Permissões", surface: "roles" },
];

const VISIBLE_QUICK_TOOLS = QUICK_TOOLS.filter((tool) =>
  isAdminSurfaceEnabled(tool.surface),
).map((tool) => ({ label: tool.label, to: resolveAdminNavPath(tool.surface) }));

function describeRolloutSource(source: RolloutSource | null): string {
  if (source === RolloutSource.LOCAL) return "local";
  if (source === RolloutSource.INHERITED) return "herdado";
  if (source === RolloutSource.DEFAULT) return "padrão";
  return "indefinido";
}

function tableStateBadge(item: OperationalTableResult) {
  if (item.state === "ok") {
    return (
      <Badge className="bg-success text-success-foreground hover:bg-success/90">
        Disponível
      </Badge>
    );
  }

  if (item.state === "missing") {
    return <Badge variant="destructive">Ausente</Badge>;
  }

  if (item.state === "error") {
    return <Badge variant="destructive">Erro</Badge>;
  }

  return <Badge variant="outline">Não provisionada</Badge>;
}

export default function AdminOperacoes() {
  const { canModerate, isChecking } = useAdminGuard();
  const { toast } = useToast();
  const { activeLocation } = useLocationContext();
  const activeLocationId = activeLocation?.id ?? null;

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [mobility, setMobility] = useState<MobilityControlsState>({
    kind: "unknown",
    reason: "read-failed",
  });
  const [moduleEnabled, setModuleEnabled] = useState(false);
  const [motoboyEnabled, setMotoboyEnabled] = useState(false);
  const [source, setSource] = useState<RolloutSource | null>(null);
  // Baseline carregado: salvar grava so o que mudou (D25).
  const [loadedControls, setLoadedControls] =
    useState<LoadedMobilityControls | null>(null);
  const [tableResults, setTableResults] = useState<OperationalTableResult[]>([]);
  const [tableCheckRunning, setTableCheckRunning] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);

  const controlsUsable = isMobilityBaselineUsable(
    loadedControls,
    activeLocationId,
  );

  const tablesSummary = useMemo(
    () => summarizeOperationalTables(tableResults, VISIBLE_CHECK_TABLES),
    [tableResults],
  );

  const loadMobilityState = useCallback(async () => {
    // Painel de módulo pausado não busca rollout (gate SSOT, defesa em
    // profundidade além de não montar a seção).
    if (!isAdminPanelEnabled("operacoes.mobility-rollout")) {
      return;
    }
    if (!activeLocationId) {
      setModuleEnabled(false);
      setMotoboyEnabled(false);
      setSource(null);
      setLoadedControls(null);
      setMobility({ kind: "unknown", reason: "no-location" });
      return;
    }

    // Toggle exibe a INTENCAO configurada; o efetivo exige tambem
    // mobilidade ativa (status exibido ao lado, D24).
    let rollout;
    try {
      rollout =
        await mobilityRolloutService.getMobilityRolloutForLocation(
          activeLocationId,
        );
    } catch (error) {
      // Falha de leitura invalida o baseline: toggles exibidos nao sao
      // estado conhecido e salvar fica bloqueado ate recarregar (Onda 13).
      setLoadedControls(null);
      setSource(null);
      setMobility({ kind: "unknown", reason: "read-failed" });
      throw error;
    }

    const derived = deriveMobilityControls(rollout, true);
    if (derived.kind !== "ready") {
      setLoadedControls(null);
      setSource(null);
      setMobility(derived);
      return;
    }

    // Mesma fonte do estado exibido (rollout efetivo): a segunda leitura
    // de motoboy devolve padrao em erro e nao pode divergir do model.
    const loaded: LoadedMobilityControls = {
      locationId: activeLocationId,
      moduleEnabled: derived.moduleEnabled,
      motoboyEnabled: derived.motoboyEnabled,
    };
    setModuleEnabled(loaded.moduleEnabled);
    setMotoboyEnabled(loaded.motoboyEnabled);
    setLoadedControls(loaded);
    setSource(rollout?.source ?? null);
    setMobility({
      kind: "ready",
      moduleEnabled: loaded.moduleEnabled,
      motoboyEnabled: loaded.motoboyEnabled,
      source: derived.source,
    });
  }, [activeLocationId]);

  const checkOperationalTables = useCallback(async () => {
    setTableCheckRunning(true);
    setDiagnosticsError(null);
    try {
      const checks = await operationalDiagnosticsService.checkTables(
        VISIBLE_CHECK_TABLES,
      );
      if (checks.length === 0 && VISIBLE_CHECK_TABLES.length > 0) {
        // Resposta vazia para tabelas pedidas é falha, não "tudo vazio".
        throw new Error("Diagnóstico operacional retornou sem resultados.");
      }
      setTableResults(checks);
    } catch (error) {
      logger.error(
        "AdminOperacoes: erro ao validar tabelas operacionais",
        error as Error,
      );
      setDiagnosticsError(
        "Não foi possível consolidar o diagnóstico das tabelas operacionais.",
      );
      toast({
        title: "Falha no diagnóstico",
        description: "Não foi possível verificar as tabelas operacionais.",
        variant: "destructive",
      });
    } finally {
      setTableCheckRunning(false);
    }
  }, [toast]);

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    setPageError(null);
    try {
      await Promise.all([loadMobilityState(), checkOperationalTables()]);
    } catch (error) {
      logger.error(
        "AdminOperacoes: erro ao recarregar superfície operacional",
        error as Error,
      );
      setPageError(
        "Não foi possível recarregar os controles operacionais desta superfície.",
      );
      toast({
        title: "Falha ao atualizar",
        description: "Revise a conectividade e tente atualizar novamente.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [checkOperationalTables, loadMobilityState]);

  useEffect(() => {
    if (!isChecking && canModerate) {
      void refreshAll();
    }
  }, [canModerate, isChecking, refreshAll]);

  const saveMobilityControls = async () => {
    if (!isAdminPanelEnabled("operacoes.mobility-rollout")) {
      toast({
        title: "Módulo pausado",
        description:
          "Mobilidade está pausada no lifecycle; controles de rollout não podem ser salvos.",
        variant: "destructive",
      });
      return;
    }
    if (!activeLocationId) {
      toast({
        title: "Localização obrigatória",
        description: "Selecione uma localização ativa para salvar os controles.",
        variant: "destructive",
      });
      return;
    }

    if (!isMobilityBaselineUsable(loadedControls, activeLocationId)) {
      toast({
        title: "Estado não carregado",
        description: "Atualize a página antes de salvar os controles.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    try {
      const result = await saveChangedMobilityControls({
        locationId: activeLocationId,
        loaded: loadedControls,
        next: { moduleEnabled, motoboyEnabled },
        setMobilityEnabled: (locationId, enabled) =>
          mobilityRolloutService.setMobilityEnabled(locationId, enabled),
        setMotoboyEnabled: (locationId, enabled) =>
          mobilityRolloutService.setMotoboyEnabled(locationId, enabled),
      });

      // Recarrega sempre: baseline e toggles refletem o que persistiu,
      // inclusive num meio-salvar. Falha na recarga nao apaga o que
      // persistiu: baseline fica invalidado (loadMobilityState) e o
      // aviso abaixo nomeia a recarga, nao a persistencia.
      let reloadFailed = false;
      try {
        await loadMobilityState();
      } catch (error) {
        reloadFailed = true;
        logger.error(
          "AdminOperacoes: erro ao recarregar apos salvar controles",
          error as Error,
        );
      }

      if (result.failed) {
        logger.error(
          "AdminOperacoes: erro ao salvar controles de mobilidade",
          result.error as Error,
        );
        toast({
          title: "Falha ao salvar",
          description: `${
            result.persisted.length
              ? `Persistiu: ${result.persisted.join(", ")}. Não persistiu: ${result.failed}.`
              : `Nenhum controle persistiu (${result.failed}).`
          }${reloadFailed ? " Recarga falhou: atualize antes de salvar de novo." : ""}`,
          variant: "destructive",
        });
        return;
      }

      toast({
        title: reloadFailed
          ? "Salvo, mas recarga falhou"
          : result.persisted.length
            ? "Operação salva"
            : "Sem alterações",
        description: reloadFailed
          ? `${result.persisted.length ? `Persistiu: ${result.persisted.join(", ")}. ` : ""}Atualize a página antes de salvar de novo.`
          : result.persisted.length
            ? `Persistiu: ${result.persisted.join(", ")}.`
            : "Nenhum controle mudou; nada foi gravado.",
        variant: reloadFailed ? "destructive" : undefined,
      });
    } catch (error) {
      logger.error(
        "AdminOperacoes: erro ao salvar controles de mobilidade",
        error as Error,
      );
      // Salvamento parcial é possível (módulo gravado, motoboy não):
      // reler para a tela mostrar o estado real, não o tentado.
      await loadMobilityState().catch(() => undefined);
      toast({
        title: "Falha ao salvar",
        description: "Não foi possível persistir os controles de mobilidade.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isChecking && !canModerate) {
    return <AdminAccessDenied />;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20" role="status">
        <Loader2
          className="h-6 w-6 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
        <span className="sr-only">Carregando operações administrativas</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-foreground">
      <AdminPageHeader
        title="Operações do Sistema"
        description="Controles administrativos críticos e diagnóstico de prontidão operacional."
        icon={Settings2}
        actions={
          <Button
            variant="outline"
            onClick={() => void refreshAll()}
            disabled={tableCheckRunning || isSaving}
          >
            {tableCheckRunning ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            Atualizar
          </Button>
        }
      />

      <AdminStatsGrid>
        <AdminPanelGate panel="operacoes.mobility-rollout">
        <AdminStatsCard
          title="Rollout mobility"
          value={
            mobility.kind === "ready"
              ? mobility.moduleEnabled
                ? "Ativo"
                : "Desligado"
              : "—"
          }
          subtitle={
            mobility.kind === "ready"
              ? `Fonte: ${describeRolloutSource(source)}`
              : mobility.reason === "no-location"
                ? "Nenhuma localização ativa"
                : "Leitura indisponível"
          }
          icon={Car}
        />
        <AdminStatsCard
          title="Modo motoboy"
          value={
            mobility.kind !== "ready"
              ? "—"
              : motoboyEnabled
                ? moduleEnabled
                  ? "Ativo"
                  : "Pré-configurado"
                : "Desligado"
          }
          subtitle={activeLocation?.name ?? "Nenhuma localização ativa"}
          icon={Settings2}
          iconColor="text-info"
        />
        </AdminPanelGate>
        <AdminStatsCard
          title="Tabelas obrigatórias"
          value={
            tablesSummary.checked
              ? `${tablesSummary.okRequired}/${tablesSummary.expectedRequired}`
              : "—"
          }
          subtitle={
            tablesSummary.readiness === "blocked"
              ? `${tablesSummary.failingRequired} pendência(s) crítica(s)`
              : tablesSummary.complete
                ? "Sem pendências críticas"
                : `Diagnóstico incompleto (${tablesSummary.checked}/${tablesSummary.expectedTotal} verificadas)`
          }
          icon={Database}
          iconColor={
            tablesSummary.readiness === "blocked"
              ? "text-destructive"
              : tablesSummary.readiness === "ready"
                ? "text-success"
                : "text-muted-foreground"
          }
        />
        <AdminStatsCard
          title="Ferramentas operacionais"
          value={VISIBLE_QUICK_TOOLS.length}
          subtitle={`${tablesSummary.checkedOptional}/${tablesSummary.expectedOptional} tabela(s) opcional(is) verificada(s)`}
          icon={Shield}
          iconColor="text-primary"
        />
      </AdminStatsGrid>

      {pageError ? (
        <AdminErrorState
          title="Falha ao atualizar operações do sistema"
          description={pageError}
          onRetry={() => void refreshAll()}
        />
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr),minmax(320px,1fr)]">
        <div className="space-y-4">
          <AdminPanelGate panel="operacoes.mobility-rollout">
          <AdminSectionCard
            title="Mobilidade por localização"
            description="Controle oficial do rollout mobility e do modo motoboy no admin."
            icon={Car}
            actions={
              <Badge variant="outline">
                {activeLocation?.name ?? "Nenhuma localização ativa"}
              </Badge>
            }
          >
            <div className="space-y-4">
              {mobility.kind === "unknown" &&
              mobility.reason === "read-failed" ? (
                <AdminErrorState
                  title="Estado de mobilidade indisponível"
                  description="Não foi possível ler o rollout atual; os controles ficam bloqueados para não salvar um estado inventado."
                  onRetry={() => void refreshAll()}
                />
              ) : null}
              <ControlRow
                id="mobility-module-enabled"
                title="Módulo de mobilidade habilitado"
                description={
                  mobility.kind === "ready"
                    ? `Fonte atual do rollout: ${describeRolloutSource(source)}.`
                    : "Estado atual desconhecido; atualize para ler o rollout."
                }
                checked={moduleEnabled}
                onCheckedChange={setModuleEnabled}
                disabled={!controlsUsable || isSaving}
              />

              <ControlRow
                id="motoboy-mode-enabled"
                title="Modo motoboy habilitado"
                description={
                  motoboyEnabled && !moduleEnabled
                    ? "Pré-configurado, mobilidade inativa: não opera até a mobilidade ser ativada."
                    : "Quando desligado, novas solicitações de entrega por motoboy ficam bloqueadas."
                }
                checked={motoboyEnabled}
                onCheckedChange={setMotoboyEnabled}
                disabled={!controlsUsable || isSaving}
              />

              <div className="flex justify-end">
                <Button
                  onClick={() => void saveMobilityControls()}
                  disabled={!controlsUsable || isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  Salvar controles
                </Button>
              </div>
            </div>
          </AdminSectionCard>
          </AdminPanelGate>

          <AdminPanelGate panel="operacoes.diagnostics">
          <AdminSectionCard
            title="Diagnóstico de tabelas operacionais"
            description="Visão objetiva do que está pronto no banco para administração do sistema."
            icon={Database}
          >
            {diagnosticsError && !tableResults.length ? (
              <AdminErrorState
                title="Falha ao carregar diagnóstico operacional"
                description={diagnosticsError}
                onRetry={() => void checkOperationalTables()}
              />
            ) : (
              <AdminDataState
                loading={tableCheckRunning && !tableResults.length}
                isEmpty={!tableCheckRunning && !tableResults.length}
                emptyTitle="Sem diagnóstico operacional"
                emptyDescription="Nenhuma tabela operacional no escopo ativo deste ambiente."
              >
                <div className="space-y-3">
                  {diagnosticsError ? (
                    <AdminErrorState
                      title="Diagnóstico parcialmente indisponível"
                      description={diagnosticsError}
                      onRetry={() => void checkOperationalTables()}
                    />
                  ) : null}

                  <AdminTable>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Recurso</TableHead>
                        <TableHead>Detalhe</TableHead>
                        <TableHead>Criticidade</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tableResults.map((item) => (
                        <TableRow key={item.table}>
                          <TableCell className="min-w-[220px]">
                            <div className="space-y-1">
                              <div className="font-medium">{item.label}</div>
                              <div className="font-mono text-[11px] text-muted-foreground">
                                {item.table}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="min-w-[320px] text-sm text-muted-foreground">
                            {item.detail ?? "Sem detalhes"}
                          </TableCell>
                          <TableCell>
                            <Badge variant={item.required ? "secondary" : "outline"}>
                              {item.required ? "Obrigatória" : "Opcional"}
                            </Badge>
                          </TableCell>
                          <TableCell>{tableStateBadge(item)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </AdminTable>

                  {tablesSummary.readiness === "blocked" ? (
                    <OperationalNotice
                      tone="destructive"
                      icon={AlertCircle}
                      text="Existem tabelas obrigatórias ausentes ou com erro. Corrija o schema antes de considerar o admin operacional em 100%."
                    />
                  ) : tablesSummary.readiness === "ready" ? (
                    <OperationalNotice
                      tone="success"
                      icon={CheckCircle2}
                      text="Infraestrutura mínima de operação administrativa validada para as tabelas obrigatórias."
                    />
                  ) : (
                    <OperationalNotice
                      tone="destructive"
                      icon={AlertCircle}
                      text={`Diagnóstico incompleto (${tablesSummary.checked}/${tablesSummary.expectedTotal} tabelas verificadas); prontidão não validada.`}
                    />
                  )}
                </div>
              </AdminDataState>
            )}
          </AdminSectionCard>
          </AdminPanelGate>
        </div>

        <div className="space-y-4">
          <AdminSectionCard
            title="Ferramentas administrativas"
            description="Acesso rápido para operação diária do sistema."
            icon={Settings2}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1">
              {VISIBLE_QUICK_TOOLS.map((tool) => (
                <Button
                  key={tool.to}
                  variant="outline"
                  className="justify-between"
                  asChild
                >
                  <Link to={tool.to}>
                    <span>{tool.label}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              ))}
            </div>
          </AdminSectionCard>

          <AdminSectionCard
            title="Leitura objetiva"
            description="Resumo do estado operacional atual e do que ainda bloqueia prontidão plena."
            icon={Shield}
            contentClassName="space-y-2 text-sm text-muted-foreground"
          >
            <p>
              Esta superfície concentra controles críticos dos módulos ativos e
              diagnóstico de schema sem acessar tabelas sensíveis diretamente da página.
            </p>
            <p>
              O admin central governa moderação e políticas globais; painéis de
              módulos pausados não montam aqui — o lifecycle do registry é a
              autoridade sobre o que está ativo.
            </p>
            <p>
              Prontidão total depende de zerar tabelas obrigatórias ausentes ou com erro e
              consolidar a leitura operacional hoje vinculada a
              `operationalDiagnosticsService` dentro de `core/admin`.
            </p>
          </AdminSectionCard>
        </div>
      </div>
    </div>
  );
}

function ControlRow({
  id,
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
      <div>
        <Label htmlFor={id} className="font-semibold">
          {title}
        </Label>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
      />
    </div>
  );
}

function OperationalNotice({
  tone,
  icon: Icon,
  text,
}: {
  tone: "destructive" | "success";
  icon: typeof AlertCircle;
  text: string;
}) {
  return (
    <div
      className={
        tone === "destructive"
          ? "flex gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          : "flex gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success"
      }
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}
