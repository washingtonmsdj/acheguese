import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  aggregateCompletedRideSessions,
  resolveCompletedRideSessionPage,
} from "../driverActivityAggregates";

// Onda48: cast integral restante do DriverActivityStatsService.
// listCompletedRideSessions adotava a pagina com `(data ?? []) as
// RideSession[]` — o agregador SSOT (onda23) so descartava data
// invalida assumindo linha-objeto com string|null. Linha nula/
// nao-registro derrubava o agregador com TypeError e o catch de
// getStats apagava o card inteiro (presenca incluida); started_at/
// completed_at numericos nasciam sessao epoch via new Date(number).
// A barreira prova a forma no juiz existente; a regra de contagem
// segue so no agregador. A paginacao mede a pagina CRUA: linha
// descartada nao encerra a busca antes do historico antigo.

const valid = {
  started_at: "2026-12-17T10:00:00.000Z",
  completed_at: "2026-12-17T10:30:00.000Z",
};

describe("onda48: resolveCompletedRideSessionPage", () => {
  it("linha valida nasce so com a projecao consumida", () => {
    const page = resolveCompletedRideSessionPage([
      { ...valid, driver_profile_id: "outro", fare: 999 },
    ]);
    expect(page.rawRowCount).toBe(1);
    expect(page.sessions).toEqual([valid]);
  });

  it("linha nula/nao-registro cai sem derrubar a pagina", () => {
    const page = resolveCompletedRideSessionPage([
      null,
      "lixo",
      42,
      [valid.started_at, valid.completed_at],
      valid,
    ]);
    expect(page.rawRowCount).toBe(5);
    expect(page.sessions).toEqual([valid]);
    const agg = aggregateCompletedRideSessions(page.sessions);
    expect(agg.completedRideCount).toBe(1);
    expect(agg.completedRideMinutesTotal).toBe(30);
  });

  it("data numerica/booleana/objeto vira ausencia, nao sessao epoch", () => {
    const page = resolveCompletedRideSessionPage([
      // 60 min de diferenca se coagido via new Date(number)
      { started_at: 1_700_000_000_000, completed_at: 1_700_003_600_000 },
      { started_at: true, completed_at: valid.completed_at },
      { started_at: valid.started_at, completed_at: { iso: valid.completed_at } },
      { started_at: "nao-e-data", completed_at: valid.completed_at },
      { started_at: null, completed_at: valid.completed_at },
    ]);
    expect(page.sessions).toEqual([
      { started_at: null, completed_at: null },
      { started_at: null, completed_at: valid.completed_at },
      { started_at: valid.started_at, completed_at: null },
      { started_at: null, completed_at: valid.completed_at },
      { started_at: null, completed_at: valid.completed_at },
    ]);
    const agg = aggregateCompletedRideSessions(page.sessions);
    expect(agg.completedRideCount).toBe(0);
    expect(agg.completedRideMinutesTotal).toBe(0);
  });

  it("payload nao-array vira pagina vazia, sem inventar linha", () => {
    for (const payload of [null, undefined, valid, "lixo", 42]) {
      expect(resolveCompletedRideSessionPage(payload)).toEqual({
        sessions: [],
        rawRowCount: 0,
      });
    }
  });

  it("rawRowCount mede a pagina crua, nao a filtrada (paginacao)", () => {
    const page = resolveCompletedRideSessionPage([null, null, valid]);
    expect(page.sessions).toHaveLength(1);
    expect(page.rawRowCount).toBe(3);
  });

  it("regra de contagem do agregador segue intacta (invertida conta 0 min)", () => {
    const page = resolveCompletedRideSessionPage([
      { started_at: valid.completed_at, completed_at: valid.started_at },
    ]);
    const agg = aggregateCompletedRideSessions(page.sessions);
    expect(agg.completedRideCount).toBe(1);
    expect(agg.completedRideMinutesTotal).toBe(0);
  });

  it("fiacao: servico usa a barreira e pagina pela contagem crua", () => {
    const svc = readFileSync(
      "src/core/mobility/services/DriverActivityStatsService.ts",
      "utf8",
    );
    expect(svc).toContain("resolveCompletedRideSessionPage(data)");
    expect(svc).toContain("sessionPage.rawRowCount < DRIVER_ACTIVITY_SESSION_PAGE_SIZE");
    expect(svc).not.toContain("as RideSession[]");
    expect(svc).toContain('.select("started_at, completed_at")');
    expect(svc).toContain(
      ".range(from, from + DRIVER_ACTIVITY_SESSION_PAGE_SIZE - 1)",
    );
    expect(svc).toContain("aggregateCompletedRideSessions(rides)");
  });
});
