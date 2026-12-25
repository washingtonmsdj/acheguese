import type {
  PublicEvent,
  PublicEventStatus,
} from "@/core/community-events/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export const PUBLIC_ACTIVE_EVENT_STATUSES: readonly PublicEventStatus[] = [
  "upcoming",
  "ongoing",
];

export function isPublicActiveEventStatus(
  status: PublicEventStatus,
): status is "upcoming" | "ongoing" {
  return status === "upcoming" || status === "ongoing";
}

function toTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Fase temporal do evento — SSOT do cliente.
 *
 * Não existe writer que transicione o status persistido de "upcoming" para
 * "ongoing" quando o evento começa (a criação grava "upcoming" e nada o
 * atualiza). Tratar o rótulo persistido como fase fazia o evento sumir das
 * listas, do detalhe e da elegibilidade de link exatamente no horário de
 * início. Por isso a fase é derivada do relógio: "upcoming"/"ongoing" são
 * apenas o conjunto ativo; quem decide se já começou/terminou é
 * date/end_date. Status terminal (completed/cancelled/unknown) continua
 * mandando, mesmo com datas futuras.
 *
 * Sem end_date, evento iniciado não fica público indefinidamente: a janela
 * ativa fecha 24h após o início.
 */
export type PublicEventPhase = "upcoming" | "ongoing" | "ended" | "inactive";

export function derivePublicEventPhase(
  event: Pick<PublicEvent, "date" | "end_date" | "status">,
  now = Date.now(),
): PublicEventPhase {
  if (!isPublicActiveEventStatus(event.status)) return "inactive";

  const startsAt = toTimestamp(event.date);
  if (startsAt === null) return "inactive";
  if (startsAt > now) return "upcoming";

  const endsAt = toTimestamp(event.end_date);
  if (endsAt !== null) return endsAt >= now ? "ongoing" : "ended";

  return startsAt >= now - DAY_MS ? "ongoing" : "ended";
}

export function isEventCurrentOrFuture(
  event: Pick<PublicEvent, "date" | "end_date" | "status">,
  now = Date.now(),
): boolean {
  const phase = derivePublicEventPhase(event, now);
  return phase === "upcoming" || phase === "ongoing";
}

/**
 * Cláusulas PostgREST que espelham `derivePublicEventPhase` para os status
 * ativos pedidos — mesma regra, sem duplicar a janela temporal na query.
 * Cada status ativo recebe a janela inteira (futuro, em andamento com fim,
 * em andamento sem fim até 24h), porque o rótulo persistido pode estar
 * atrasado em relação ao relógio.
 */
export function buildActiveEventFreshnessClauses(
  statuses: readonly PublicEventStatus[],
  now = new Date(),
): string[] {
  const nowIso = now.toISOString();
  const ongoingFloorIso = new Date(now.getTime() - DAY_MS).toISOString();
  const clauses: string[] = [];

  for (const status of statuses) {
    if (!isPublicActiveEventStatus(status)) continue;
    clauses.push(
      `and(status.eq.${status},date.gt.${nowIso})`,
      `and(status.eq.${status},date.lte.${nowIso},end_date.gte.${nowIso})`,
      `and(status.eq.${status},date.lte.${nowIso},end_date.is.null,date.gte.${ongoingFloorIso})`,
    );
  }

  return clauses;
}
