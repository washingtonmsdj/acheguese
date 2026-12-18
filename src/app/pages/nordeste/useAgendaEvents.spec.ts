import { describe, expect, it, vi } from "vitest";
import type { PublicEvent } from "@/core/community-events/types";

vi.mock("@/core/community-events/services/EventReadService", () => ({
  eventsReadService: { getEventsStrict: vi.fn() },
}));

import {
  daysUntilEvent,
  isAgendaTerritoryEvent,
  selectAgendaEvents,
} from "./useAgendaEvents";

function event(partial: Partial<PublicEvent>): PublicEvent {
  return {
    id: "evt-1",
    title: "Evento",
    description: "",
    date: "2026-12-20T22:00:00.000Z",
    location: "Campo do Natureza",
    organizer_profile_id: "org-1",
    category: "esportivo",
    current_participants: 0,
    status: "upcoming",
    created_at: "2026-12-17T00:00:00.000Z",
    updated_at: "2026-12-17T00:00:00.000Z",
    ...partial,
  };
}

/**
 * Onda 279: /agenda lê a fonte real (`events` via EventReadService);
 * nenhum item vive hardcoded no cliente.
 */
describe("useAgendaEvents (seleção da agenda pública)", () => {
  it("evento sem bairro informado entra (cadastro do admin/organizador)", () => {
    expect(isAgendaTerritoryEvent(event({ neighborhood: null }))).toBe(true);
    expect(isAgendaTerritoryEvent(event({ neighborhood: "  " }))).toBe(true);
    expect(isAgendaTerritoryEvent(event({}))).toBe(true);
  });

  it("bairro do Complexo entra, com ou sem acento/caixa", () => {
    expect(
      isAgendaTerritoryEvent(event({ neighborhood: "Nordeste de Amaralina" })),
    ).toBe(true);
    expect(isAgendaTerritoryEvent(event({ neighborhood: "santa cruz" }))).toBe(
      true,
    );
    expect(
      isAgendaTerritoryEvent(
        event({ neighborhood: "Complexo do Nordeste de Amaralina" }),
      ),
    ).toBe(true);
  });

  it("bairro explicitamente fora do Complexo não entra na agenda do bairro", () => {
    expect(isAgendaTerritoryEvent(event({ neighborhood: "Pituba" }))).toBe(
      false,
    );
    expect(isAgendaTerritoryEvent(event({ neighborhood: "Barra" }))).toBe(
      false,
    );
  });

  it("selectAgendaEvents filtra fora-do-território e data inválida, preservando a ordem da fonte", () => {
    const items = selectAgendaEvents([
      event({ id: "a", neighborhood: "Santa Cruz" }),
      event({ id: "b", neighborhood: "Pituba" }),
      event({ id: "c", date: "não-é-data" }),
      event({ id: "d", neighborhood: null }),
    ]);
    expect(items.map((i) => i.id)).toEqual(["a", "d"]);
  });

  it("daysUntilEvent conta dias de calendário em America/Sao_Paulo", () => {
    // 2026-12-17 23:30 em SP = 2026-12-18T02:30Z; evento 2026-12-20 19:00 SP.
    const now = new Date("2026-12-18T02:30:00.000Z");
    expect(daysUntilEvent("2026-12-20T22:00:00.000Z", now)).toBe(3);
    expect(daysUntilEvent("2026-12-18T02:00:00.000Z", now)).toBe(0);
    expect(daysUntilEvent("2026-12-16T12:00:00.000Z", now)).toBe(-1);
  });
});
