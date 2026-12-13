import type { Event } from "../types";
import { eventLifecycle, type EventLifecycle } from "./eventLifecycle";

export interface EventDetailState {
  lifecycle: EventLifecycle;
  /** Inscrição/ingresso só em evento ativo. */
  canRegister: boolean;
  /** Check-in só em evento ativo. */
  canCheckin: boolean;
  /** Avaliação só depois que encerrou de verdade (não cancelado, não em andamento). */
  canReview: boolean;
  /** Cancelar inscrição só faz sentido antes de encerrar/cancelar. */
  canCancelRegistration: boolean;
  /** Banner honesto no topo; null quando ativo. */
  banner: { title: string; description: string } | null;
}

type DetailEvent = Pick<Event, "status" | "start_date" | "end_date">;

/**
 * O que a página de detalhe pode oferecer, pelo ciclo de vida real.
 * Status persistido atrasado não reabre inscrição: publicado com fim no
 * passado está encerrado (ver eventLifecycle).
 */
export function eventDetailState(
  event: DetailEvent,
  now = Date.now(),
): EventDetailState {
  const lifecycle = eventLifecycle(event, now);
  const active = lifecycle === "ativo";

  const banner =
    lifecycle === "encerrado"
      ? {
          title: "Este evento já encerrou",
          description:
            "As inscrições estão fechadas. Veja abaixo como foi e outros eventos do bairro.",
        }
      : lifecycle === "cancelado"
        ? {
            title: "Este evento foi cancelado",
            description:
              "As inscrições estão fechadas e o evento não vai acontecer nesta data.",
          }
        : lifecycle === "data-invalida"
          ? {
              title: "Data deste evento não confirmada",
              description:
                "Não foi possível confirmar a data, então as inscrições estão fechadas por enquanto.",
            }
          : null;

  return {
    lifecycle,
    canRegister: active,
    canCheckin: active,
    canReview: lifecycle === "encerrado",
    canCancelRegistration: active,
    banner,
  };
}
