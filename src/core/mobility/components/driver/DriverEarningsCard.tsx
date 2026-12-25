import { Calendar, DollarSign, TrendingUp, Wallet } from "lucide-react";
import type { DriverEarnings } from "@/core/mobility/types";
import { formatBrlNoCents } from "@/shared/utils/currency";
import { cn } from "@/shared/utils/cn";

interface DriverEarningsCardProps {
  earnings: DriverEarnings;
  onCardClick?: (period: "today" | "week" | "month" | "total") => void;
}

/**
 * Ganhos só são afirmados com prova (onda 327b, resíduo da 311b): este card
 * é montado direto nas páginas Motorista/Motoboy com o objeto do hook, sem
 * a validação que a Central ganhou. Valor ausente/NaN/infinito derrubava a
 * tela inteira (formatBrlNoCents lança RangeError), negativo e período
 * maior que o total eram exibidos como fato. Hoje ⊆ semana, hoje ⊆ mês e
 * semana/mês ⊆ total são invariantes da soma (useDriverDashboardBase);
 * fora disso o conjunto é corrupção e nada é afirmado — zero provado
 * continua zero.
 */
function isProvenEarnings(
  earnings: DriverEarnings | null | undefined,
): earnings is DriverEarnings {
  if (!earnings || typeof earnings !== "object") return false;
  const { today, week, month, total } = earnings;
  const values = [today, week, month, total];
  if (
    values.some(
      (value) =>
        typeof value !== "number" || !Number.isFinite(value) || value < 0,
    )
  ) {
    return false;
  }
  // Somas em float de centavos/100: tolerância só para erro de representação.
  const EPS = 1e-6;
  return (
    today <= week + EPS &&
    today <= month + EPS &&
    week <= total + EPS &&
    month <= total + EPS
  );
}

export function DriverEarningsCard({
  earnings,
  onCardClick,
}: DriverEarningsCardProps) {
  if (!isProvenEarnings(earnings)) {
    return (
      <div className="w-full rounded-2xl border border-border bg-card p-3 text-card-foreground">
        <p className="text-sm font-medium">Ganhos indisponíveis</p>
        <p className="text-xs text-muted-foreground">
          Não foi possível confirmar os valores agora. Isso não significa que
          você não tenha ganhos.
        </p>
      </div>
    );
  }

  const items = [
    {
      label: "Hoje",
      value: earnings.today,
      icon: Wallet,
      color: "text-success",
      bg: "bg-success/10",
      period: "today" as const,
    },
    {
      label: "Semana",
      value: earnings.week,
      icon: TrendingUp,
      color: "text-primary",
      bg: "bg-primary/10",
      period: "week" as const,
    },
    {
      label: "Mês",
      value: earnings.month,
      icon: Calendar,
      color: "text-info",
      bg: "bg-info/10",
      period: "month" as const,
    },
    {
      label: "Total",
      value: earnings.total,
      icon: DollarSign,
      color: "text-warning",
      bg: "bg-warning/10",
      period: "total" as const,
    },
  ];

  return (
    <div className="w-full rounded-2xl border border-border bg-card p-3 text-card-foreground">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {items.map((item) => {
          const content = (
            <>
              <div className="mb-0.5 flex items-center gap-1">
                <item.icon
                  className={cn("h-3 w-3", item.color)}
                  aria-hidden="true"
                />
                <span className="text-[0.6rem] text-muted-foreground">
                  {item.label}
                </span>
              </div>
              <p className={cn("text-base font-bold", item.color)}>
                {formatBrlNoCents(item.value)}
              </p>
            </>
          );
          // Sem handler não há ação: não fingir botão clicável.
          return onCardClick ? (
            <button
              key={item.label}
              type="button"
              onClick={() => onCardClick(item.period)}
              className={cn(
                "rounded-xl p-2 text-left transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                item.bg,
              )}
            >
              {content}
            </button>
          ) : (
            <div key={item.label} className={cn("rounded-xl p-2", item.bg)}>
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
