import type { Event } from "../types";

export type EventLifecycle = "ativo" | "encerrado" | "cancelado" | "data-invalida";

type LifecycleEvent = Pick<Event, "status" | "start_date" | "end_date">;

function timestamp(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Estado de exibição do evento. Status persistido pode estar atrasado:
 * "publicado" com fim no passado já encerrou, mesmo sem virar "finalizado".
 * Sem end_date, o início passado não encerra sozinho (pode estar acontecendo);
 * só encerra sem fim quando o status diz finalizado.
 */
export function eventLifecycle(event: LifecycleEvent, now = Date.now()): EventLifecycle {
  if (event.status === "cancelado") return "cancelado";
  if (event.status === "finalizado") return "encerrado";
  const startsAt = timestamp(event.start_date);
  if (startsAt === null) return "data-invalida";
  const endsAt = timestamp(event.end_date);
  if (endsAt !== null && endsAt < now) return "encerrado";
  if (event.end_date && endsAt === null) return "data-invalida";
  return "ativo";
}

export function isEndedLifecycle(lifecycle: EventLifecycle): boolean {
  return lifecycle !== "ativo";
}

export interface PartitionedFavorites<T extends LifecycleEvent> {
  active: T[];
  ended: T[];
}

/** Ativos do mais próximo pro mais distante; encerrados do mais recente pro mais antigo. */
export function partitionFavoriteEvents<T extends LifecycleEvent>(
  events: readonly T[],
  now = Date.now(),
): PartitionedFavorites<T> {
  const active: T[] = [];
  const ended: T[] = [];
  for (const event of events) {
    (isEndedLifecycle(eventLifecycle(event, now)) ? ended : active).push(event);
  }
  const start = (event: T) => timestamp(event.start_date) ?? Number.POSITIVE_INFINITY;
  active.sort((a, b) => start(a) - start(b));
  ended.sort((a, b) => start(b) - start(a));
  return { active, ended };
}
