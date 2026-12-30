/* eslint-disable react-hooks/exhaustive-deps */
import { useEffect, useRef, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { useToast } from "@/shared/hooks/use-toast";
import { Settings, Save, RefreshCw } from "lucide-react";
import { logger } from "@/shared/utils/logger";
import { useLocationContext } from "@/core/location";
import { adminMobilityRuntimeService } from "@/core/admin/services/AdminMobilityRuntimeService";

/**
 * Configuracoes de mobilidade da localizacao ativa.
 *
 * SSOT: o unico ajuste persistido e o toggle de motoboy
 * (`module_rollouts.config.motoboy_enabled`, via
 * AdminMobilityRuntimeService/MotoboyFlagService). Nenhum controle
 * local sem persistencia e exibido como configuracao salva (a secao
 * ficticia "Prioridade por Destino" saiu na onda 308A).
 *
 * Erro de leitura nao vira estado inventado: enquanto o valor real
 * nao foi carregado (`motoboyLoaded=false` + alerta), switch e salvar
 * ficam desabilitados, para o admin nao sobrescrever a configuracao
 * real as cegas.
 */
export function MobilitySettingsPanel() {
  const { toast } = useToast();
  const { activeLocation } = useLocationContext();

  const activeLocationId = activeLocation?.id ?? null;
  const activeLocationName = activeLocation?.name ?? "Nenhuma localizacao selecionada";

  // Fail-closed: o painel nasce carregando e desligado. O toggle so
  // reflete "ligado" apos leitura confirmada da config do territorio;
  // erro/atraso de leitura nunca afirma nem salva "ligado" por omissao.
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [motoboyModeEnabled, setMotoboyModeEnabled] = useState(false);
  const [motoboyLoaded, setMotoboyLoaded] = useState(false);
  const [mobilityActive, setMobilityActive] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // Guarda de corrida: so a leitura mais recente pode afirmar estado.
  // Resposta tardia de localizacao anterior (ou de recarga antiga) e
  // descartada — nao sobrescreve, nao destrava apos falha da leitura
  // atual e nao trava painel ja confirmado.
  const loadSequenceRef = useRef(0);

  useEffect(() => {
    void loadSettings();
    return () => {
      loadSequenceRef.current += 1;
    };
  }, [activeLocationId]);

  const loadSettings = async () => {
    const sequence = ++loadSequenceRef.current;
    const isCurrentLoad = () => sequence === loadSequenceRef.current;
    setLoading(true);
    setLoadError(false);
    setMotoboyLoaded(false);
    setMotoboyModeEnabled(false);
    setMobilityActive(false);
    try {

      if (!activeLocationId) {
        setMotoboyModeEnabled(false);
        return;
      }

      // Intencao + status lado a lado; erro de leitura propaga e o
      // painel segue desligado/travado (nao afirma estado nao lido).
      const state = await adminMobilityRuntimeService.getMotoboyAdminState(activeLocationId);
      if (!isCurrentLoad()) return;
      setMotoboyModeEnabled(state.configuredEnabled);
      setMobilityActive(state.mobilityActive);
      setMotoboyLoaded(true);
    } catch (error) {
      if (!isCurrentLoad()) return;
      setMotoboyModeEnabled(false);
      setMobilityActive(false);
      setMotoboyLoaded(false);
      setLoadError(true);
      logger.error("Erro ao carregar configuracoes:", error);
      toast({
        title: "Erro",
        description: "Nao foi possivel carregar as configuracoes de mobilidade.",
        variant: "destructive",
      });
    } finally {
      if (isCurrentLoad()) setLoading(false);
    }
  };

  const saveSettings = async () => {
    if (!motoboyLoaded) {
      toast({
        title: "Configuracao nao carregada",
        description: "Recarregue o painel antes de salvar o modo motoboy.",
        variant: "destructive",
      });
      return;
    }

    if (!activeLocationId) {
      toast({
        title: "Localizacao obrigatoria",
        description: "Selecione uma localizacao ativa para salvar o modo motoboy.",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);
    try {
      await adminMobilityRuntimeService.setMotoboyEnabled(activeLocationId, motoboyModeEnabled);

      toast({
        title: "Configuracoes salvas",
        description: `Modo motoboy ${motoboyModeEnabled ? "ativado" : "desativado"} para ${activeLocationName}.`,
      });
    } catch (error) {
      logger.error("Erro ao salvar configuracoes:", error);
      toast({
        title: "Erro",
        description: "Nao foi possivel salvar as configuracoes.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-center">
            <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Settings className="h-5 w-5 text-primary" />
              <CardTitle>Configuracoes de Mobilidade</CardTitle>
            </div>
            <Badge variant="outline" className="text-xs">
              {activeLocationName}
            </Badge>
          </div>
          <CardDescription>
            Configure recursos operacionais por localizacao ativa.
          </CardDescription>
        </CardHeader>
      </Card>

      {loadError && (
        <Card className="border-destructive/40 bg-destructive/5" role="alert">
          <CardContent className="p-4">
            <p className="text-sm text-destructive">
              Nao foi possivel carregar as configuracoes desta localizacao. O
              estado atual do modo motoboy e desconhecido; recarregue antes
              de alterar ou salvar.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-primary" />
            <CardTitle>Modo Motoboy</CardTitle>
          </div>
          <CardDescription>
            Ativa ou desativa novas solicitacoes de entrega por motoboy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/50">
            <div className="space-y-1">
              <Label htmlFor="motoboy-enabled" className="text-sm font-semibold">
                Permitir entregas por motoboy
              </Label>
              <p className="text-xs text-muted-foreground">
                Quando desligado, novas entregas sao bloqueadas no fluxo operacional.
              </p>
              <p className="text-xs text-muted-foreground" role="status">
                {!motoboyLoaded
                  ? "Estado nao confirmado: recarregue antes de salvar."
                  : mobilityActive
                    ? motoboyModeEnabled
                      ? "Mobilidade ativa e motoboy ligado (efetivo)."
                      : "Mobilidade ativa, motoboy desligado."
                    : motoboyModeEnabled
                      ? "Motoboy pre-configurado, mobilidade inativa: nao opera ate a mobilidade ser ativada."
                      : "Mobilidade inativa e motoboy desligado."}
              </p>
            </div>
            <Switch
              id="motoboy-enabled"
              checked={motoboyModeEnabled}
              onCheckedChange={setMotoboyModeEnabled}
              disabled={!activeLocationId || !motoboyLoaded || saving}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={loadSettings} disabled={saving}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Recarregar
        </Button>
        <Button
          onClick={saveSettings}
          disabled={saving || loading || !motoboyLoaded || !activeLocationId}
          className="bg-primary hover:bg-primary/90"
        >
          <Save className="h-4 w-4 mr-2" />
          {saving ? "Salvando..." : "Salvar Configuracoes"}
        </Button>
      </div>

      <Card className="border-warning/20 bg-warning/5">
        <CardContent className="p-4">
          <p className="text-xs text-muted-foreground">
            <strong>Nota:</strong> O toggle de motoboy e persistido em
            <code> module_rollouts.config </code>
            da localizacao ativa.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}


