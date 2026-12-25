/**
 * StatCard
 *
 * Card de estatística reutilizável (admin de motoristas).
 * Os valores são contagens: só inteiro >= 0 provado é fato. Valor fora do
 * contrato (NaN, infinito, negativo, fracionário, texto) vira "—"
 * (desconhecido), nunca número inventado nem exibido como fato.
 */

import { Card } from "@/shared/components/ui/card";
import { cn } from "@/shared/utils/cn";
import type { StatCardProps } from "../../sections/types";

function provenCount(value: unknown): string | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? String(parsed) : null;
  }
  return null;
}

export function StatCard({ stat }: StatCardProps) {
  const raw: Record<string, unknown> =
    stat && typeof stat === "object" ? (stat as unknown as Record<string, unknown>) : {};
  const label =
    typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : "Indicador";
  const value = provenCount(raw.value);
  const color = typeof raw.color === "string" ? raw.color : undefined;
  const Icon =
    typeof raw.icon === "function" ||
    (raw.icon !== null && typeof raw.icon === "object")
      ? (raw.icon as StatCardProps["stat"]["icon"])
      : null;

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-1">
        {Icon ? <Icon className={cn("h-4 w-4", color)} aria-hidden="true" /> : null}
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <div
        className={cn("text-2xl font-bold", color)}
        aria-label={value === null ? `${label}: valor indisponível` : undefined}
      >
        {value ?? "—"}
      </div>
    </Card>
  );
}
