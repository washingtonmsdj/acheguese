import { formatDistanceToNow } from "date-fns";

import { ptBR } from "@/shared/utils/dateLocale";

export interface PostRelativeTime {
  label: string;
  /** Só presente quando o timestamp é provado; nunca ecoa valor inválido. */
  dateTime?: string;
}

const UNKNOWN_TIME: PostRelativeTime = { label: "data não informada" };

/**
 * Tempo relativo do card só a partir de timestamp provado.
 *
 * `formatDistanceToNow(new Date(invalido))` lança RangeError e derruba a
 * renderização do feed inteiro por causa de um post com `created_at`
 * ausente/corrompido. Sem prova, o card declara que não sabe a data —
 * nunca inventa "agora" nem ecoa o valor cru no atributo dateTime.
 */
export function resolvePostRelativeTime(createdAt: unknown): PostRelativeTime {
  if (typeof createdAt !== "string" || !createdAt.trim()) {
    return UNKNOWN_TIME;
  }

  const raw = createdAt.trim();
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return UNKNOWN_TIME;
  }

  // Data de calendário impossível ("2026-02-30") é rolada pelo parser para
  // outro dia em silêncio; o prefixo yyyy-mm-dd precisa existir de verdade.
  const datePart = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (datePart) {
    const [, year, month, day] = datePart;
    const probe = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      probe.getUTCFullYear() !== Number(year) ||
      probe.getUTCMonth() !== Number(month) - 1 ||
      probe.getUTCDate() !== Number(day)
    ) {
      return UNKNOWN_TIME;
    }
  }

  return {
    label: formatDistanceToNow(date, { addSuffix: true, locale: ptBR }),
    dateTime: raw,
  };
}
