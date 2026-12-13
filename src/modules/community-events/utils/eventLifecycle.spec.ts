import { describe, expect, it } from "vitest";
import {
  eventLifecycle,
  partitionFavoriteEvents,
} from "./eventLifecycle";
import type { Event } from "../types";

const NOW = Date.parse("2026-12-12T12:00:00Z");

function ev(partial: Partial<Event>): Event {
  return {
    status: "publicado",
    start_date: "2026-12-20T12:00:00Z",
    ...partial,
  } as Event;
}

describe("eventLifecycle", () => {
  it("publicado com fim no passado encerrou mesmo sem status finalizado", () => {
    expect(
      eventLifecycle(
        ev({ start_date: "2026-12-01T12:00:00Z", end_date: "2026-12-01T18:00:00Z" }),
        NOW,
      ),
    ).toBe("encerrado");
  });

  it("acontecendo agora (início passado, fim futuro) segue ativo", () => {
    expect(
      eventLifecycle(
        ev({ status: "em_andamento", start_date: "2026-12-12T10:00:00Z", end_date: "2026-12-12T18:00:00Z" }),
        NOW,
      ),
    ).toBe("ativo");
  });

  it("cancelado e finalizado vencem a data", () => {
    expect(eventLifecycle(ev({ status: "cancelado" }), NOW)).toBe("cancelado");
    expect(eventLifecycle(ev({ status: "finalizado" }), NOW)).toBe("encerrado");
  });

  it("data inválida não vira ativo nem quebra", () => {
    expect(eventLifecycle(ev({ start_date: "não-é-data" }), NOW)).toBe("data-invalida");
    expect(eventLifecycle(ev({ end_date: "lixo" }), NOW)).toBe("data-invalida");
  });
});

describe("partitionFavoriteEvents", () => {
  it("separa ativos/encerrados e ordena cada grupo", () => {
    const soon = ev({ id: "soon", start_date: "2026-12-13T12:00:00Z" });
    const later = ev({ id: "later", start_date: "2026-12-25T12:00:00Z" });
    const old = ev({ id: "old", status: "finalizado", start_date: "2026-11-01T12:00:00Z" });
    const recentEnded = ev({
      id: "recent",
      start_date: "2026-12-10T12:00:00Z",
      end_date: "2026-12-10T18:00:00Z",
    });
    const cancelled = ev({ id: "cancelled", status: "cancelado", start_date: "2026-12-30T12:00:00Z" });

    const { active, ended } = partitionFavoriteEvents(
      [later, old, cancelled, soon, recentEnded],
      NOW,
    );
    expect(active.map((e) => e.id)).toEqual(["soon", "later"]);
    expect(ended.map((e) => e.id)).toEqual(["cancelled", "recent", "old"]);
  });
});
