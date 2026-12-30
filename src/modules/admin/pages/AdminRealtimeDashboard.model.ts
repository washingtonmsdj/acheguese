/**
 * Modelo honesto do dashboard em tempo real (onda 330A).
 *
 * Regras: erro de atualização não apaga a última leitura confirmada
 * (vira "ready-stale", rotulada na página); ausência de leitura nunca é
 * tela em branco nem zero; valor impossível (NaN, negativo, fração em
 * contagem, taxa fora de 0–100, nota fora da escala) vira "--", nunca
 * fato exibido nem exceção do formatador de moeda.
 */

export type RealtimeDashboardState =
  | "loading"
  | "error"
  | "empty"
  | "ready"
  | "ready-stale";

export function deriveRealtimeDashboardState(input: {
  loading: boolean;
  hasMetrics: boolean;
  hasError: boolean;
}): RealtimeDashboardState {
  if (!input.hasMetrics) {
    if (input.loading) return "loading";
    return input.hasError ? "error" : "empty";
  }
  return input.hasError ? "ready-stale" : "ready";
}

export function formatRealtimeTime(value: string | null | undefined): string {
  if (!value) return "horário não informado";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "horário não informado";
  return date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isValidCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

export function formatRealtimeCount(value: number): string {
  return value !== null && isValidCount(value) ? String(value) : "--";
}

export function formatRealtimeRate(value: number): string {
  return Number.isFinite(value) && value >= 0 && value <= 100
    ? `${value}%`
    : "--";
}

export function formatRealtimeMoney(
  value: number,
  formatter: (amount: number) => string,
): string {
  return Number.isFinite(value) && value >= 0 ? formatter(value) : "--";
}

/** Nota 0 é o padrão de "sem leitura" do serviço, não avaliação real. */
export function formatDriverRating(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0 || value > 5) return "--";
  if (value === 0) return "sem avaliação";
  return value.toFixed(1);
}

export function formatDriverRides(value: number | null): string {
  return value !== null && isValidCount(value)
    ? `${value} corridas`
    : "corridas não informadas";
}
