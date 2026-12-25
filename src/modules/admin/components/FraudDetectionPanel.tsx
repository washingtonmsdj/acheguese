/**
 * Painel Administrativo de Detecção de Fraudes
 *
 * Exibe alertas de fraude detectados automaticamente e permite revisão.
 */

import { useState, useEffect } from "react";
import { Card } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Textarea } from "@/shared/components/ui/textarea";
import { profileService } from "@/core/profiles/services";
import {
  AdminFraudService,
  type AdminFraudAlertRow,
  type FraudRideSummary,
} from "@/core/admin/services/AdminFraudService";
import { FRAUD_ALERT_STATUS } from "@/modules/admin/types/fraudDetection";

import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingUp,
  Shield,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { logger } from "@/shared/utils/logger";

type FraudDriverSummary = {
  profile?: { name?: string | null } | null;
};
type FraudAlertExtended = AdminFraudAlertRow & {
  ride?: FraudRideSummary | null;
  driver?: FraudDriverSummary | null;
};

export function FraudDetectionPanel() {
  const [alerts, setAlerts] = useState<FraudAlertExtended[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAlert, setSelectedAlert] = useState<FraudAlertExtended | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");
  // null = ainda nao lido / leitura falhou; nunca exibir 0 inventado.
  const [stats, setStats] = useState<{
    total: number;
    pending: number;
    critical: number;
  } | null>(null);
  const [alertsError, setAlertsError] = useState(false);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    loadAlerts();
    loadStats();
  }, []);

  const loadAlerts = async () => {
    try {
      const rawAlerts = await AdminFraudService.getAlerts(50);

      const rideIds = [
        ...new Set(
          rawAlerts
            .map((alert) => alert.ride_id)
            .filter((rideId): rideId is string => Boolean(rideId)),
        ),
      ];
      const driverProfileIds = [
        ...new Set(
          rawAlerts
            .map((alert) => alert.driver_profile_id)
            .filter((profileId): profileId is string => Boolean(profileId)),
        ),
      ];

      const [rideSummaries, driversData] = await Promise.all([
        AdminFraudService.getRideSummaries(rideIds),
        profileService.getProfilesSummary(driverProfileIds),
      ]);

      const rideMap = new Map(
        rideSummaries.map((ride) => [ride.id, ride] as const),
      );
      const driverMap = new Map(
        driversData.map((driver) => [
          driver.id,
          { id: driver.id, name: driver.displayName },
        ]),
      );

      setAlertsError(false);
      setAlerts(
        rawAlerts.map((alert) => ({
          ...alert,
          ride: alert.ride_id ? (rideMap.get(alert.ride_id) ?? null) : null,
          driver: alert.driver_profile_id
            ? { profile: driverMap.get(alert.driver_profile_id) ?? null }
            : null,
        })),
      );
    } catch (error) {
      logger.error("Error loading alerts:", error);
      setAlertsError(true);
      toast.error("Erro ao carregar alertas");
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const s = await AdminFraudService.getStats();
      setStats(s);
      setStatsError(false);
    } catch (error) {
      logger.error("Erro ao carregar estatísticas:", error);
      setStats(null);
      setStatsError(true);
    }
  };

  const updateAlertStatus = async (
    alertId: string,
    newStatus: AdminFraudAlertRow["status"],
  ) => {
    try {
      await AdminFraudService.updateAlertStatus(
        alertId,
        newStatus,
        resolutionNotes || undefined,
      );
      toast.success("Status atualizado");
      setSelectedAlert(null);
      setResolutionNotes("");
      loadAlerts();
      loadStats();
    } catch (error) {
      logger.error("Error updating alert status:", error);
      toast.error("Erro ao atualizar status");
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "critical":
        return "bg-red-500/10 text-red-500 border-red-500/20";
      case "high":
        return "bg-orange-500/10 text-orange-500 border-orange-500/20";
      case "medium":
        return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
      default:
        return "bg-blue-500/10 text-blue-500 border-blue-500/20";
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case FRAUD_ALERT_STATUS.CONFIRMED:
        return "bg-red-500/10 text-red-500";
      case FRAUD_ALERT_STATUS.FALSE_POSITIVE:
        return "bg-green-500/10 text-green-500";
      case FRAUD_ALERT_STATUS.RESOLVED:
        return "bg-blue-500/10 text-blue-500";
      case FRAUD_ALERT_STATUS.INVESTIGATING:
        return "bg-yellow-500/10 text-yellow-500";
      default:
        return "bg-gray-500/10 text-gray-500";
    }
  };

  const getFraudTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      quick_ride: "Corrida rápida",
      zero_distance: "Distância zero",
      pattern_quick_rides: "Padrão: corridas rápidas",
      pattern_zero_distance: "Padrão: distância zero",
      fake_completion: "Conclusão falsa",
    };
    return Object.entries(labels).find(([key]) => key === type)?.[1] ?? type;
  };

  if (loading) {
    return <div className="p-8 text-center">Carregando...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Shield className="h-6 w-6 text-red-500" />
          Detecção de Fraudes
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Sistema automático de detecção de padrões suspeitos
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 bg-card border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <TrendingUp className="h-5 w-5 text-blue-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{stats ? stats.total : "—"}</p>
              <p className="text-xs text-muted-foreground">Total de Alertas</p>
            </div>
          </div>
        </Card>

        <Card className="p-4 bg-card border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-yellow-500/10 flex items-center justify-center">
              <Clock className="h-5 w-5 text-yellow-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{stats ? stats.pending : "—"}</p>
              <p className="text-xs text-muted-foreground">Pendentes</p>
            </div>
          </div>
        </Card>

        <Card className="p-4 bg-card border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-500/10 flex items-center justify-center">
              <AlertTriangle className="h-5 w-5 text-red-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{stats ? stats.critical : "—"}</p>
              <p className="text-xs text-muted-foreground">Críticos</p>
            </div>
          </div>
        </Card>
      </div>

      {statsError && (
        <p className="text-sm text-red-500">
          Não foi possível carregar as estatísticas de fraude.
        </p>
      )}
      {stats && stats.total > alerts.length && !alertsError && (
        <p className="text-sm text-muted-foreground">
          Mostrando {alerts.length} de {stats.total} alertas (mais recentes
          primeiro).
        </p>
      )}

      <div className="space-y-3">
        {alertsError ? (
          <Card className="p-8 text-center bg-card border-border">
            <AlertTriangle className="h-12 w-12 text-red-500 mx-auto mb-3" />
            <p className="text-foreground font-semibold">
              Não foi possível carregar os alertas de fraude
            </p>
            <p className="text-sm text-muted-foreground mb-4">
              A fila não foi lida — isto não significa que esteja vazia.
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setLoading(true);
                loadAlerts();
                loadStats();
              }}
            >
              Tentar novamente
            </Button>
          </Card>
        ) : alerts.length === 0 ? (
          <Card className="p-8 text-center bg-card border-border">
            <Shield className="h-12 w-12 text-green-500 mx-auto mb-3" />
            <p className="text-foreground font-semibold">
              Nenhum alerta de fraude
            </p>
            <p className="text-sm text-muted-foreground">
              Sistema funcionando normalmente
            </p>
          </Card>
        ) : (
          alerts.map((alert) => (
            <Card
              key={alert.id}
              className={`p-4 bg-card border ${
                alert.severity === "critical"
                  ? "border-red-500/30"
                  : "border-border"
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge className={getSeverityColor(alert.severity)}>
                      {String(alert.severity ?? "low").toUpperCase()}
                    </Badge>
                    <Badge className={getStatusColor(alert.status)}>
                      {alert.status}
                    </Badge>
                    <span className="text-sm font-semibold text-foreground">
                      {getFraudTypeLabel(String(alert.fraud_type ?? "unknown"))}
                    </span>
                  </div>

                  <p className="text-sm text-foreground">
                    {String(alert.description ?? "")}
                  </p>

                  {alert.evidence && Object.keys(alert.evidence).length > 0 && (
                    <div className="p-3 rounded-lg bg-muted/50 text-xs space-y-1">
                      <p className="font-semibold text-foreground">Evidências:</p>
                      {alert.evidence.duration_minutes && (
                        <p className="text-muted-foreground">
                          • Duração: {alert.evidence.duration_minutes} minutos
                        </p>
                      )}
                      {alert.evidence.quick_rides_count && (
                        <p className="text-muted-foreground">
                          • Corridas rápidas: {alert.evidence.quick_rides_count}
                        </p>
                      )}
                      {alert.evidence.zero_distance_count && (
                        <p className="text-muted-foreground">
                          • Distância zero: {alert.evidence.zero_distance_count}
                        </p>
                      )}
                    </div>
                  )}

                  {alert.ride && (
                    <div className="text-xs text-muted-foreground">
                      <p>
                        Corrida: {alert.ride.origin ?? "Origem não informada"} →{" "}
                        {alert.ride.destination ?? "Destino não informado"}
                      </p>
                    </div>
                  )}

                  {alert.driver && (
                    <div className="text-xs text-muted-foreground">
                      <p>Motorista: {alert.driver.profile?.name}</p>
                    </div>
                  )}

                  <p className="text-xs text-muted-foreground">
                    {new Date(alert.created_at).toLocaleString("pt-BR")}
                  </p>
                </div>

                {alert.status === FRAUD_ALERT_STATUS.PENDING && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedAlert(alert)}
                    className="flex-shrink-0"
                  >
                    <Eye className="h-4 w-4 mr-1" />
                    Revisar
                  </Button>
                )}
              </div>

              {selectedAlert?.id === alert.id && (
                <div className="mt-4 pt-4 border-t border-border space-y-3">
                  <Textarea
                    placeholder="Notas da revisão (opcional)..."
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    className="min-h-[80px] bg-background"
                  />
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      onClick={() => updateAlertStatus(alert.id, FRAUD_ALERT_STATUS.CONFIRMED)}
                      className="bg-red-500 hover:bg-red-600"
                    >
                      <XCircle className="h-4 w-4 mr-1" />
                      Confirmar Fraude
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => updateAlertStatus(alert.id, FRAUD_ALERT_STATUS.FALSE_POSITIVE)}
                      className="bg-green-500 hover:bg-green-600"
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1" />
                      Falso Positivo
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => updateAlertStatus(alert.id, FRAUD_ALERT_STATUS.INVESTIGATING)}
                    >
                      Investigar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedAlert(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
