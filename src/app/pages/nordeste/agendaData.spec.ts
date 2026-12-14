import { describe, expect, it } from "vitest";
import { AGENDA, daysUntil, upcomingAgenda } from "./agendaData";

/**
 * T3 (#50): /agenda é a vitrine pública de eventos do portal.
 * Só data confirmada e futura entra; item vencido sai sozinho.
 */
describe("agendaData (/agenda)", () => {
  it("antes de tudo: lista completa em ordem de data", () => {
    const items = upcomingAgenda("2026-12-01");
    expect(items.map((i) => i.id)).toEqual([
      "copa-favela-2026-final",
      "quabales-encerramento-2026",
    ]);
    const dates = items.map((i) => i.date);
    expect(dates).toEqual([...dates].sort());
  });

  it("no dia do evento ele ainda aparece (fronteira inclusiva)", () => {
    expect(upcomingAgenda("2026-12-12").map((i) => i.id)).toContain(
      "copa-favela-2026-final",
    );
  });

  it("item com data passada sai da agenda sozinho", () => {
    expect(upcomingAgenda("2026-12-13").map((i) => i.id)).toEqual([
      "quabales-encerramento-2026",
    ]);
  });

  it("depois do último item a agenda fica vazia, sem inventar evento", () => {
    expect(upcomingAgenda("2026-12-18")).toEqual([]);
  });

  it("todo item publicado tem id, data ISO, tag e título", () => {
    for (const item of AGENDA) {
      expect(item.id).not.toBe("");
      expect(item.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(item.tag).not.toBe("");
      expect(item.title).not.toBe("");
    }
    expect(new Set(AGENDA.map((i) => i.id)).size).toBe(AGENDA.length);
  });

  it("daysUntil conta dias inteiros a partir de hoje", () => {
    const now = new Date(2026, 11, 14, 23, 59);
    expect(daysUntil("2026-12-14", now)).toBe(0);
    expect(daysUntil("2026-12-17", now)).toBe(3);
    expect(daysUntil("2026-12-12", now)).toBe(-2);
  });
});
