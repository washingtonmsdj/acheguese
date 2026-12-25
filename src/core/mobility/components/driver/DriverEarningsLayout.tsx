import { useNavigate } from "react-router-dom";
import { CalendarDays, RotateCcw, TrendingUp, Wallet } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { DriverEarningsCard } from "@/core/mobility/components/driver/DriverEarningsCard";
import { WeeklyEarningsChart } from "@/core/mobility/components/driver/WeeklyEarningsChart";
import { useMotoristaPage } from "@/core/mobility/hooks/useMotoristaPage";
import { getMobilityServicePath } from "@/core/mobility/routes/mobilityNavigation";
import { formatBrlNoCents } from "@/shared/utils/currency";

export interface DriverEarningsLayoutProps {
  /**
   * Tipo de servico: "motorista" ou "motoboy"
   */
  service: "motorista" | "motoboy";
}

type DriverEarningsValues = {
  today: number;
  week: number;
  month: number;
  total: number;
};

/** Ganho só é fato com os quatro valores provados: finito e não-negativo. */
function provenEarnings(value: unknown): DriverEarningsValues | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const amounts = [row.today, row.week, row.month, row.total];
  if (
    amounts.some(
      (amount) =>
        typeof amount !== "number" || !Number.isFinite(amount) || amount < 0,
    )
  ) {
    return null;
  }
  return {
    today: row.today as number,
    week: row.week as number,
    month: row.month as number,
    total: row.total as number,
  };
}

/**
 * DriverEarningsLayout
 *
 * Layout compartilhado para pagina de ganhos de motorista/motoboy.
 * Reutiliza os componentes DriverEarningsCard e WeeklyEarningsChart.
 *
 * Este componente renderiza o layout das rotas operacionais da Central.
 * /central/motorista/ganhos e /central/motoboy/ganhos.
 */
export function DriverEarningsLayout({ service }: DriverEarningsLayoutProps) {
  const navigate = useNavigate();
  const shell = useMotoristaPage();
  const driverEarnings = provenEarnings(shell.driverEarnings);
  const driverProfileId =
    typeof shell.driverProfileId === "string"
      ? shell.driverProfileId.trim()
      : "";

  const isMotorista = service === "motorista";
  const earningsTitle = isMotorista
    ? "Resumo de ganhos por corrida"
    : "Resumo de ganhos por entrega";
  const earningsDescription = isMotorista
    ? "Ganhos, taxas e consolidado da operacao de motorista."
    : "Consolidado da operacao de motoboy.";
  const weeklyTitle = "Resumo semanal";
  const weeklyDescription = isMotorista
    ? "Fluxo recente de ganhos em corridas."
    : "Fluxo recente de ganhos em entregas.";
  const actionLabel = isMotorista
    ? "Revisar configuracoes de corridas"
    : "Revisar configuracoes de entregas";

  // Erro/carregando/sem perfil nunca vira R$ 0: os valores derivam das
  // corridas lidas pelo shell, então sem leitura provada não há ganho
  // afirmável (onda311b). Zero só aparece com perfil + valores válidos.
  if (shell.loading) {
    return (
      <Card className="border-border">
        <CardContent className="p-4 text-sm text-muted-foreground">
          Carregando ganhos…
        </CardContent>
      </Card>
    );
  }

  if (shell.error || !driverProfileId || !driverEarnings) {
    return (
      <Card className="border-border">
        <CardHeader>
          <CardTitle>Ganhos indisponíveis</CardTitle>
          <CardDescription>
            Não foi possível comprovar os ganhos agora. Nenhum valor foi
            assumido como zero.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void shell.refetch()}
          >
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        {[
          { label: "Hoje", value: formatBrlNoCents(driverEarnings.today), icon: Wallet },
          { label: "Semana", value: formatBrlNoCents(driverEarnings.week), icon: CalendarDays },
          { label: "Mes", value: formatBrlNoCents(driverEarnings.month), icon: TrendingUp },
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

      <div className="grid gap-4 xl:grid-cols-[0.95fr,1.05fr]">
        <Card className="border-border">
          <CardHeader>
            <CardTitle>{earningsTitle}</CardTitle>
            <CardDescription>{earningsDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <DriverEarningsCard earnings={driverEarnings} />
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader>
            <CardTitle>{weeklyTitle}</CardTitle>
            <CardDescription>{weeklyDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <WeeklyEarningsChart driverProfileId={driverProfileId} />
          </CardContent>
        </Card>
      </div>

      <Button
        variant="outline"
        className="w-full justify-between"
        onClick={() =>
          navigate(
            service === "motorista"
              ? getMobilityServicePath("motorista", "configuracoes")
              : getMobilityServicePath("motoboy", "configuracoes"),
          )
        }
      >
        {actionLabel}
        <RotateCcw className="h-4 w-4" />
      </Button>
    </div>
  );
}
