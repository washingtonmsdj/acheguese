import { useMemo } from "react";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Car, PlayCircle, RotateCcw, Route, ShieldAlert } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { CanonicalDriverRidesList as DriverRidesList } from "@/core/mobility/components/driver/CanonicalDriverRidesList";
import { useMotoristaPage } from "@/core/mobility/hooks/useMotoristaPage";
import { getMobilityServicePath } from "@/core/mobility/routes/mobilityNavigation";
import { getRecordValue } from "@/shared/utils/recordLookup";
import { formatBrl } from "@/shared/utils/currency";
import { normalizeTrustRiskLevel } from "@/core/mobility/services/trustDecision";
import type { MobilityRide } from "@/core/mobility/types/ride";

type RideLike = MobilityRide & {
  ride_mode?: string | null;
  type?: string | null;
  passenger_trust_risk_level?: string | null;
};

/**
 * So modo provado de passageiro entra nesta pagina (onda319b): o recorte
 * por complemento (`!isDeliveryRide`) promovia `ride_mode` nulo/sujo —
 * que o mapper produz de proposito para modo fora do contrato — a
 * corrida de passageiro aceitavel, com botao de aceitar e acoes de
 * embarque. Entrega e modo desconhecido ficam fora; nada e inventado.
 */
function isProvenPassengerRide(ride: RideLike): boolean {
  return ride?.ride_mode === "ride";
}

const TRUST_RISK_LABELS: Record<string, string> = {
  watchlist: "Passageiro em observacao",
  restricted: "Prioridade reduzida",
  critical: "Revisao admin",
};

function getTrustRiskLabel(ride: RideLike): string | null {
  // Fail-closed: so literal exato do contrato vira selo; desconhecido/sujo
  // (alias legado, maiusculas, texto livre) = sem selo, nunca a string crua.
  const risk = normalizeTrustRiskLevel(ride?.passenger_trust_risk_level);
  if (!risk || risk === "trusted") return null;
  return getRecordValue(TRUST_RISK_LABELS, risk) ?? null;
}

/**
 * DriverRidesLayout
 *
 * Layout compartilhado para pagina de corridas de motorista.
 * Reutiliza o componente DriverRidesList e o hook useMotoristaPage.
 *
 * Este componente renderiza o layout operacional canonico
 * /central/motorista/corridas.
 */
export function DriverRidesLayout() {
  const navigate = useNavigate();
  const shell = useMotoristaPage();

  const listsProven =
    Array.isArray(shell.availableRides) &&
    Array.isArray(shell.activeRides) &&
    Array.isArray(shell.completedByMe);
  const availableRides = useMemo(
    () =>
      Array.isArray(shell.availableRides)
        ? shell.availableRides.filter((ride: RideLike) => isProvenPassengerRide(ride))
        : [],
    [shell.availableRides],
  );
  const acceptedRides = useMemo(
    () =>
      Array.isArray(shell.activeRides)
        ? shell.activeRides.filter((ride: RideLike) => isProvenPassengerRide(ride))
        : [],
    [shell.activeRides],
  );
  const historyRides = useMemo(
    () =>
      Array.isArray(shell.completedByMe)
        ? shell.completedByMe.filter((ride: RideLike) => isProvenPassengerRide(ride))
        : [],
    [shell.completedByMe],
  );
  const driverProfileId =
    typeof shell.currentDriverId === "string" ? shell.currentDriverId.trim() : "";

  // Erro/carregando/sem perfil nunca vira "0 disponiveis / nenhuma corrida /
  // offline" (onda319b, mesmo padrao de ganhos 311B e entregas 317B): sem
  // perfil as consultas do shell ficam desabilitadas e as listas chegam
  // vazias sem prova. Zero e vazio so com perfil + listas lidas sem erro.
  if (shell.loading) {
    return (
      <Card className="border-border">
        <CardContent className="p-4 text-sm text-muted-foreground">
          Carregando corridas…
        </CardContent>
      </Card>
    );
  }

  if (shell.error || !driverProfileId || !listsProven) {
    return (
      <Card className="border-border">
        <CardHeader>
          <CardTitle>Corridas indisponíveis</CardTitle>
          <CardDescription>
            Não foi possível confirmar suas corridas agora. Tente novamente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => void shell.refetch()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {shell.isSuspended ? (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive">
          Sua conta operacional esta suspensa. Pedidos de corrida nao serao exibidos.
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-4">
        {[
          { label: "Disponiveis", value: availableRides.length, icon: Route },
          { label: "Ativas", value: acceptedRides.length, icon: PlayCircle },
          { label: "Historico", value: historyRides.length, icon: Car },
          { label: "Em operacao", value: shell.isDriverOnline ? "Online" : "Offline", icon: ShieldAlert },
        ].map((item) => (
          <Card key={item.label} className="border-border">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <item.icon className="h-4 w-4 text-primary" />
                <span className="text-xs uppercase tracking-wide text-muted-foreground">{item.label}</span>
              </div>
              <p className="mt-2 text-2xl font-semibold text-foreground">{item.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="border-border xl:col-span-2">
          <CardHeader>
            <CardTitle>Corridas disponiveis e em andamento</CardTitle>
            <CardDescription>
              Marketplace de corridas de passageiro, sem misturar com entregas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DriverRidesList
              rides={acceptedRides as MobilityRide[]}
              type="accepted"
              loading={shell.loading}
              onStartPickupRoute={shell.startPassengerPickupRoute}
              onConfirmBoarding={shell.confirmPassengerBoarding}
              onStart={(rideId) => shell.startRide(rideId)}
              onComplete={(rideId) => {
                const ride = acceptedRides.find((item) => item.id === rideId);
                if (ride) shell.handleOpenCompleteDialog(ride as MobilityRide);
              }}
              onCancel={(rideId) => {
                const ride = acceptedRides.find((item) => item.id === rideId);
                if (ride) shell.handleOpenCancelDialog(ride as MobilityRide);
              }}
            />

            <div className="mt-4 space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Pedidos disponiveis</h3>
              <div className="space-y-3">
                {availableRides.length > 0 ? (
                  availableRides.map((ride: RideLike) => (
                    <div key={ride.id} className="rounded-2xl border border-border bg-background p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {String(ride.origin ?? "")} {"->"} {String(ride.destination ?? "")}
                          </p>
                          <p className="text-xs text-muted-foreground">{String(ride.passenger?.name ?? "Solicitacao de corrida")}</p>
                          {getTrustRiskLabel(ride) ? (
                            <Badge variant="outline" className="mt-2">
                              {getTrustRiskLabel(ride)}
                            </Badge>
                          ) : null}
                        </div>
                        <Badge variant="outline">
                          {parseFareMoney(ride.suggested_price) != null ? formatBrl(parseFareMoney(ride.suggested_price) as number) : "Sem valor"}
                        </Badge>
                      </div>
                      <Button className="w-full" disabled={!shell.isDriverOnline || shell.actionsLoading} onClick={() => shell.acceptRide(ride.id)}>
                        Aceitar corrida
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Button>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Nenhuma corrida disponivel no momento.</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader>
            <CardTitle>Historico e acoes</CardTitle>
            <CardDescription>Acompanhamento rapido da operacao de corridas.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button className="w-full justify-between" onClick={() => navigate(getMobilityServicePath("motorista", "disponibilidade"))}>
              Ajustar disponibilidade
              <RotateCcw className="h-4 w-4" />
            </Button>
            <Button variant="outline" className="w-full justify-between" onClick={() => navigate(getMobilityServicePath("motorista", "ganhos"))}>
              Ver ganhos
              <RotateCcw className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border">
        <CardHeader>
          <CardTitle>Historico recente</CardTitle>
          <CardDescription>Corridas concluidas e desempenho recente.</CardDescription>
        </CardHeader>
        <CardContent>
          <DriverRidesList rides={historyRides as MobilityRide[]} type="history" loading={shell.loading} />
        </CardContent>
      </Card>
    </div>
  );
}
