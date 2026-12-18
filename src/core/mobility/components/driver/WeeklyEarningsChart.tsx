import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, TrendingUp } from "lucide-react";
import {
  DriverEarningsReadService,
  type DriverEarningReadRow,
} from "@/core/mobility/services/DriverEarningsReadService";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { formatBrlNoCents } from "@/shared/utils/currency";
import { resolveFareAmountOrNull } from "@/core/mobility/services/fareMoney";
import { logger } from "@/shared/utils/logger";

interface WeeklyEarningsChartProps {
  driverProfileId: string;
}

interface DailyEarning {
  day: string;
  amount: number;
}

const DAY_NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

function getEarningTimestamp(earning: DriverEarningReadRow): string {
  return earning.completed_at ?? earning.updated_at;
}

function getEarningAmount(earning: DriverEarningReadRow): number {
  return resolveFareAmount(earning.final_price, earning.actual_fare);
}

export function WeeklyEarningsChart({
  driverProfileId,
}: WeeklyEarningsChartProps) {
  const [weeklyData, setWeeklyData] = useState<DailyEarning[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Resposta tardia de outro motorista/conta nunca sobrescreve a atual:
  // só a consulta mais recente pode gravar dados, erro ou loading.
  const requestGeneration = useRef(0);

  const fetchWeeklyEarnings = useCallback(async () => {
    // Sem identidade não há semana zerada afirmável: é erro, não vazio
    // comprovado (onda311b).
    const generation = ++requestGeneration.current;
    const isCurrent = () => requestGeneration.current === generation;

    // Sem perfil provado nao existe semana de R$ 0: ausencia de identidade
    // e erro, nao ganho zero, e nada e consultado.
    if (!driverProfileId.trim()) {
      setWeeklyData([]);
      setError(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(false);
    try {
      const today = new Date();
      const startOfWindow = new Date(today);
      startOfWindow.setHours(0, 0, 0, 0);
      startOfWindow.setDate(startOfWindow.getDate() - 6);

      const earnings = await DriverEarningsReadService.list(driverProfileId, {
        sinceIso: startOfWindow.toISOString(),
      });
      if (!isCurrent()) return;

      if (!Array.isArray(earnings)) {
        throw new Error("Driver earnings list is missing");
      }
      // Linha com timestamp ilegível não pode sumir do total em silêncio:
      // o total da semana seria afirmado sobre um subconjunto.
      for (const earning of earnings) {
        const earningDate = new Date(getEarningTimestamp(earning));
        if (Number.isNaN(earningDate.getTime())) {
          throw new Error("Driver earning row has an invalid timestamp");
        }
      }

      const result: DailyEarning[] = [];
      const bucketByDate = new Map<string, DailyEarning>();
      for (let i = 6; i >= 0; i -= 1) {
        const date = new Date(today);
        date.setDate(today.getDate() - i);
        const bucket: DailyEarning = {
          day: DAY_NAMES[date.getDay()],
          amount: 0,
        };
        result.push(bucket);
        bucketByDate.set(date.toDateString(), bucket);
      }

      for (const earning of earnings) {
        const earningDate = new Date(getEarningTimestamp(earning));
        if (Number.isNaN(earningDate.getTime())) {
          // Linha sem data provada nao some do total em silencio.
          throw new Error("Ganho semanal com data invalida");
        }
        const bucket = bucketByDate.get(earningDate.toDateString());
        if (!bucket) continue; // fora da janela de 7 dias: filtro, nao erro
        const amount = resolveFareAmountOrNull(
          earning.final_price,
          earning.actual_fare,
        );
        if (amount === null) {
          // Corrida da semana sem valor provado nao vira R$ 0 no total.
          throw new Error("Ganho semanal sem valor provado");
        }
        bucket.amount += amount;
      }

      setWeeklyData(result);
    } catch (fetchError) {
      if (!isCurrent()) return;
      logger.error("Error fetching weekly earnings:", fetchError);
      setWeeklyData([]);
      setError(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [driverProfileId]);

  useEffect(() => {
    void fetchWeeklyEarnings();
    return () => {
      requestGeneration.current += 1;
    };
  }, [fetchWeeklyEarnings]);

  if (loading) {
    return (
      <Card className="border p-5">
        <div className="mb-4 flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <h3 className="text-sm font-bold text-foreground">Resumo semanal</h3>
        </div>
        <div className="space-y-3" aria-label="Carregando ganhos semanais">
          {[1, 2, 3, 4, 5, 6, 7].map((item) => (
            <div key={item} className="flex items-center gap-3">
              <div className="h-3 w-8 animate-pulse rounded bg-secondary/50" />
              <div className="h-3 flex-1 animate-pulse rounded bg-secondary/50" />
              <div className="h-3 w-14 animate-pulse rounded bg-secondary/50" />
            </div>
          ))}
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="space-y-3 border border-destructive/25 bg-destructive/5 p-4">
        <div className="flex items-start gap-2">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Ganhos semanais indisponíveis
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Não foi possível consultar os valores concluídos. Nenhum valor foi assumido como zero.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void fetchWeeklyEarnings()}
        >
          Tentar novamente
        </Button>
      </Card>
    );
  }

  const maxValue = Math.max(...weeklyData.map((item) => item.amount), 1);
  const totalWeek = weeklyData.reduce((sum, item) => sum + item.amount, 0);

  return (
    <Card className="border p-3">
      <div className="mb-3 flex items-center gap-2">
        <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 className="text-sm font-bold text-foreground">Resumo semanal</h3>
      </div>
      <div className="space-y-2">
        {weeklyData.map((data) => (
          <div key={data.day} className="flex items-center gap-2">
            <span className="w-7 text-[0.65rem] text-muted-foreground">
              {data.day}
            </span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-secondary/50">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${(data.amount / maxValue) * 100}%` }}
              />
            </div>
            <span className="w-14 text-right text-xs font-semibold text-primary">
              {formatBrlNoCents(data.amount)}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between border-t pt-2">
        <span className="text-xs text-muted-foreground">Total da semana</span>
        <span className="text-sm font-bold text-success">
          {formatBrlNoCents(totalWeek)}
        </span>
      </div>
    </Card>
  );
}
