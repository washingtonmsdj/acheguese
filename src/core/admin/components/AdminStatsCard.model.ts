/**
 * Modelo de exibição do AdminStatsCard (cartão de métrica compartilhado
 * pelos painéis admin). Métrica não provada nunca vira número inventado:
 * valor numérico não finito (NaN/Infinity, típico de divisão por
 * denominador zerado nas stats) e texto vazio exibem "--", a mesma
 * convenção já usada por AdminMapa/AdminIdentidade em erro. Zero finito
 * provado continua "0".
 */
export function adminStatsValueDisplay(value: string | number): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "--";
  }
  return value.trim() === "" ? "--" : value;
}

export interface AdminStatsTrendDisplay {
  label: string;
  tone: "positive" | "negative" | "neutral";
}

/**
 * Tendência só é exibida com percentual finito. O sinal vem do próprio
 * valor (nunca "+-5%" nem queda sem "-"); `isPositive` é o sentimento
 * (ex.: queda de churn é boa) e só define a cor. Variação zero é neutra,
 * sem "+0%" verde inventando crescimento.
 */
export function adminStatsTrendDisplay(
  trend: { value: number; isPositive: boolean } | undefined,
): AdminStatsTrendDisplay | null {
  if (!trend || !Number.isFinite(trend.value)) return null;
  if (trend.value === 0) return { label: "0%", tone: "neutral" };
  const sign = trend.value > 0 ? "+" : "-";
  return {
    label: `${sign}${Math.abs(trend.value)}%`,
    tone: trend.isPositive ? "positive" : "negative",
  };
}
