import { useQuery } from "@tanstack/react-query";
import type { PublicEvent } from "@/core/community-events/types";
import {
  LAUNCH_COMMUNITY_MEMBER_LABELS,
  LAUNCH_COMMUNITY_NAME,
} from "@/core/routing/utils/publicTerritoryFallbacks";

/**
 * Agenda pública do Complexo: fonte única é a tabela `events`
 * (a mesma que o admin escreve em AdminEventos e que a lista pública
 * de eventos lê), via EventReadService.getEventsStrict({ upcoming }).
 * A policy "Events viewable" libera SELECT anon/authenticated para
 * status upcoming/ongoing — nenhum dado de agenda vive no cliente.
 *
 * getEventsStrict lança em erro de leitura: erro nunca vira lista
 * vazia. Quem consome distingue carregando / erro / vazio.
 */

function normalizeLabel(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

const TERRITORY_LABELS = [
  ...LAUNCH_COMMUNITY_MEMBER_LABELS,
  LAUNCH_COMMUNITY_NAME,
].map(normalizeLabel);

/**
 * Evento pertence à agenda do Complexo quando o bairro não foi
 * informado (cadastro do admin/organizador sem neighborhood) ou
 * quando é um dos bairros do Complexo. Bairro explicitamente de
 * fora do território não entra numa agenda que se diz do bairro.
 */
export function isAgendaTerritoryEvent(event: PublicEvent): boolean {
  const neighborhood = event.neighborhood?.trim();
  if (!neighborhood) return true;
  const normalized = normalizeLabel(neighborhood);
  return TERRITORY_LABELS.some(
    (label) => normalized === label || normalized.includes(label),
  );
}

export function selectAgendaEvents(events: PublicEvent[]): PublicEvent[] {
  return events.filter(
    (event) =>
      isAgendaTerritoryEvent(event) &&
      Number.isFinite(new Date(event.date).getTime()),
  );
}

const SP_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function spCalendarDay(date: Date): number {
  const [y, m, d] = SP_DATE.format(date).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

/** Dias inteiros de calendário (America/Sao_Paulo) entre hoje e o evento. */
export function daysUntilEvent(iso: string, now: Date = new Date()): number {
  return spCalendarDay(new Date(iso)) - spCalendarDay(now);
}

export function useAgendaEvents() {
  return useQuery({
    queryKey: ["nordeste-agenda-events"],
    queryFn: async () => {
      // Sob demanda: o leitor de eventos traz o cliente do banco e o núcleo da
      // conta (~800 KB). A página inicial aparece antes e não espera por ele.
      const { eventsReadService } = await import(
        "@/core/community-events/services/EventReadService"
      );
      return selectAgendaEvents(
        await eventsReadService.getEventsStrict({ upcoming: true }),
      );
    },
  });
}
