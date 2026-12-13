import { describe, expect, it } from "vitest";
import { eventDetailState } from "./eventDetailState";
import type { Event } from "../types";

const NOW = Date.parse("2026-12-12T12:00:00Z");

function ev(partial: Partial<Event>): Event {
  return {
    status: "publicado",
    start_date: "2026-12-20T12:00:00Z",
    end_date: "2026-12-20T18:00:00Z",
    ...partial,
  } as Event;
}

describe("eventDetailState", () => {
  it("ativo: inscreve, check-in e cancela; sem banner; ainda não avalia", () => {
    const state = eventDetailState(ev({}), NOW);
    expect(state.lifecycle).toBe("ativo");
    expect(state.canRegister).toBe(true);
    expect(state.canCheckin).toBe(true);
    expect(state.canCancelRegistration).toBe(true);
    expect(state.canReview).toBe(false);
    expect(state.banner).toBeNull();
  });

  it("acontecendo agora segue ativo e não avalia antes de terminar", () => {
    const state = eventDetailState(
      ev({
        status: "em_andamento",
        start_date: "2026-12-12T10:00:00Z",
        end_date: "2026-12-12T18:00:00Z",
      }),
      NOW,
    );
    expect(state.canRegister).toBe(true);
    expect(state.canReview).toBe(false);
  });

  it("encerrado pelo relógio (status atrasado): fecha inscrição/check-in, abre avaliação, banner honesto", () => {
    const state = eventDetailState(
      ev({ start_date: "2026-12-01T12:00:00Z", end_date: "2026-12-01T18:00:00Z" }),
      NOW,
    );
    expect(state.lifecycle).toBe("encerrado");
    expect(state.canRegister).toBe(false);
    expect(state.canCheckin).toBe(false);
    expect(state.canCancelRegistration).toBe(false);
    expect(state.canReview).toBe(true);
    expect(state.banner?.title).toContain("encerrou");
  });

  it("cancelado: nada de inscrição, check-in ou avaliação", () => {
    const state = eventDetailState(ev({ status: "cancelado" }), NOW);
    expect(state.lifecycle).toBe("cancelado");
    expect(state.canRegister).toBe(false);
    expect(state.canCheckin).toBe(false);
    expect(state.canReview).toBe(false);
    expect(state.banner?.title).toContain("cancelado");
  });

  it("data inválida: inscrições fechadas sem inventar data", () => {
    const state = eventDetailState(ev({ start_date: "não-é-data" }), NOW);
    expect(state.lifecycle).toBe("data-invalida");
    expect(state.canRegister).toBe(false);
    expect(state.canReview).toBe(false);
    expect(state.banner).not.toBeNull();
  });
});
