import type { Business } from "@/core/business/types/Business";

/**
 * Apresentação honesta da visão geral da Central: cada fato exibido precisa
 * ser sustentado pelo dado. Contagem inválida não vira "sem avaliações",
 * média fora da escala não é exibida como nota, dia com horário incompleto
 * ou impossível não conta como "configurado" e o endereço mostrado é o
 * mesmo que decide a sugestão de completar o perfil (SSOT da página).
 */

export function formatOverviewRating(
  rating: number,
  totalReviews: number,
): string {
  if (!Number.isInteger(totalReviews) || totalReviews < 0) {
    return "Indisponível";
  }
  if (totalReviews === 0) return "Sem avaliações";
  const countLabel = `${totalReviews} ${totalReviews === 1 ? "avaliação" : "avaliações"}`;
  if (!Number.isFinite(rating) || rating <= 0 || rating > 5) {
    return countLabel;
  }
  return `${rating.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} · ${totalReviews}`;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface OverviewDaySchedule {
  open?: string;
  close?: string;
  closed?: boolean;
}

/** Rótulo do dia, ou null quando o horário não sustenta afirmação alguma. */
export function formatOverviewDaySchedule(
  schedule: OverviewDaySchedule | undefined,
): string | null {
  if (!schedule) return null;
  if (schedule.closed) return "Fechado";
  if (
    schedule.open &&
    schedule.close &&
    TIME_PATTERN.test(schedule.open) &&
    TIME_PATTERN.test(schedule.close) &&
    schedule.open !== schedule.close
  ) {
    return `${schedule.open}–${schedule.close}`;
  }
  return null;
}

export function resolveOverviewAddress(
  business: Pick<Business, "business_address" | "address">,
): string | null {
  const direct = business.business_address?.trim();
  if (direct) return direct;
  const street = business.address?.street?.trim();
  if (!street) return null;
  const number = business.address?.number?.trim();
  return number ? `${street}, ${number}` : street;
}
