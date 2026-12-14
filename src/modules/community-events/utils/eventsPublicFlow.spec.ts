import { describe, expect, it } from "vitest";
import { partitionFavoriteEvents } from "./eventLifecycle";
import { eventDetailState } from "./eventDetailState";
import { parseEventCheckinQrPayload } from "./checkinQr";
import type { Event } from "../types";

/**
 * T3 (#50): fluxo público lista -> detalhe -> inscrição/check-in,
 * offline, com as funções reais do módulo (sem mock de contrato).
 * Suspenso não existe como status: rascunho não publica e
 * cancelado fecha tudo; a leitura pública só aceita status ativo.
 */
const NOW = Date.parse("2026-12-14T12:00:00Z");
const EVENT_ID = "123e4567-e89b-12d3-a456-426614174000";
const CHECKIN_CODE = "123e4567-e89b-12d3-a456-426614174001";
const PROFILE_ID = "123e4567-e89b-12d3-a456-426614174002";

function ev(partial: Partial<Event>): Event {
  return {
    id: EVENT_ID,
    status: "publicado",
    start_date: "2026-12-20T12:00:00Z",
    end_date: "2026-12-20T18:00:00Z",
    ...partial,
  } as Event;
}

describe("fluxo público de eventos (T3)", () => {
  it("lista separa ativos de encerrados/cancelados, ativos por proximidade", () => {
    const longe = ev({ id: "longe", start_date: "2026-12-25T12:00:00Z", end_date: "2026-12-25T18:00:00Z" });
    const perto = ev({ id: "perto" });
    const encerrado = ev({
      id: "encerrado",
      start_date: "2026-12-01T12:00:00Z",
      end_date: "2026-12-01T18:00:00Z",
    });
    const cancelado = ev({ id: "cancelado", status: "cancelado" });

    const { active, ended } = partitionFavoriteEvents(
      [longe, encerrado, perto, cancelado],
      NOW,
    );
    expect(active.map((e) => e.id)).toEqual(["perto", "longe"]);
    expect(ended.map((e) => e.id).sort()).toEqual(["cancelado", "encerrado"]);
  });

  it("detalhe ativo abre inscrição e check-in; encerrado e cancelado fecham", () => {
    const ativo = eventDetailState(ev({}), NOW);
    expect(ativo.canRegister).toBe(true);
    expect(ativo.canCheckin).toBe(true);

    const encerrado = eventDetailState(
      ev({ start_date: "2026-12-01T12:00:00Z", end_date: "2026-12-01T18:00:00Z" }),
      NOW,
    );
    expect(encerrado.canRegister).toBe(false);
    expect(encerrado.canCheckin).toBe(false);
    expect(encerrado.canReview).toBe(true);

    const cancelado = eventDetailState(ev({ status: "cancelado" }), NOW);
    expect(cancelado.canRegister).toBe(false);
    expect(cancelado.canCheckin).toBe(false);
    expect(cancelado.canReview).toBe(false);
    expect(cancelado.banner?.title).toContain("cancelado");
  });

  it("QR de check-in válido carrega evento, código e perfil", () => {
    const payload = parseEventCheckinQrPayload({
      eventId: EVENT_ID,
      checkinCode: CHECKIN_CODE,
      profileId: PROFILE_ID,
      timestamp: "2026-12-20T12:05:00Z",
    });
    expect(payload.eventId).toBe(EVENT_ID);
    expect(payload.checkinCode).toBe(CHECKIN_CODE);
    expect(payload.profileId).toBe(PROFILE_ID);
  });

  it("QR de outro evento não confere com o evento selecionado", () => {
    const payload = parseEventCheckinQrPayload({
      eventId: "123e4567-e89b-12d3-a456-426614174099",
      checkinCode: CHECKIN_CODE,
    });
    // Mesma trava do painel do organizador: eventId precisa conferir.
    expect(payload.eventId).not.toBe(EVENT_ID);
  });

  it("QR malformado é recusado, sem check-in por chute", () => {
    expect(() => parseEventCheckinQrPayload(null)).toThrow();
    expect(() => parseEventCheckinQrPayload({})).toThrow();
    expect(() =>
      parseEventCheckinQrPayload({ eventId: "não-uuid", checkinCode: CHECKIN_CODE }),
    ).toThrow();
    expect(() =>
      parseEventCheckinQrPayload({ eventId: EVENT_ID, checkinCode: "1234" }),
    ).toThrow();
  });
});
