import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 288B (resíduo 287B) — irmãos de getEventsPage que ainda engoliam
// erro: getEvents/getByBounds/getEventsByOrganizerProfile/getRecentEvents
// e counts (getTotalEventsCount/getEventsCreatedInPeriod). Falha de
// leitura PROPAGA (erro != vazio/zero); vazio/zero real preservado.

type Payload = {
  data: unknown[] | null;
  error: { message: string } | null;
  count?: number | null;
};

const db = vi.hoisted(() => ({
  payload: { data: [], error: null, count: 0 } as Payload,
  rejection: null as Error | null,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const method of [
        "select",
        "eq",
        "gte",
        "in",
        "limit",
        "lte",
        "not",
        "or",
        "order",
        "range",
      ]) {
        chain[method] = () => chain;
      }
      chain.then = (
        resolve: (value: Payload) => unknown,
        reject: (reason: unknown) => unknown,
      ) =>
        db.rejection
          ? Promise.reject(db.rejection).then(resolve, reject)
          : Promise.resolve(db.payload).then(resolve, reject);
      return chain;
    },
  },
}));

vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));

import { eventsReadService } from "@/core/community-events/services/EventReadService";

const row = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Feira do bairro",
  description: "Feira livre",
  date: "2099-01-01T12:00:00.000Z",
  end_date: null,
  status: "upcoming",
  location: "Praça central",
  category: "comunitario",
  created_at: "2026-01-01T00:00:00.000Z",
};

const bounds: [number, number, number, number] = [-39, -13, -38, -12];
const profileId = "22222222-2222-4222-8222-222222222222";
const start = new Date("2026-01-01T00:00:00.000Z");
const end = new Date("2026-02-01T00:00:00.000Z");

const listReads: Array<[string, () => Promise<unknown>]> = [
  ["getEvents", () => eventsReadService.getEvents({ upcoming: true })],
  ["getByBounds", () => eventsReadService.getByBounds(bounds)],
  [
    "getEventsByOrganizerProfile",
    () => eventsReadService.getEventsByOrganizerProfile(profileId),
  ],
  ["getRecentEvents", () => eventsReadService.getRecentEvents()],
];

const countReads: Array<[string, () => Promise<number>]> = [
  ["getTotalEventsCount", () => eventsReadService.getTotalEventsCount()],
  [
    "getEventsCreatedInPeriod",
    () => eventsReadService.getEventsCreatedInPeriod(start, end),
  ],
];

describe("irmãos de leitura de eventos — erro != vazio (onda288b)", () => {
  beforeEach(() => {
    db.payload = { data: [], error: null, count: 0 };
    db.rejection = null;
  });

  it.each(listReads)("%s: erro do banco propaga, nao vira []", async (_name, read) => {
    db.payload = { data: null, error: { message: "permission denied" }, count: null };

    await expect(read()).rejects.toEqual({ message: "permission denied" });
  });

  it.each(countReads)("%s: erro do banco propaga, nao vira 0", async (_name, read) => {
    db.payload = { data: null, error: { message: "permission denied" }, count: null };

    await expect(read()).rejects.toEqual({ message: "permission denied" });
  });

  it("falha de transporte (rejeicao) propaga em lista e count", async () => {
    db.rejection = new Error("network down");

    await expect(eventsReadService.getEvents()).rejects.toThrow("network down");
    await expect(eventsReadService.getTotalEventsCount()).rejects.toThrow("network down");
  });

  it.each(listReads)("%s: vazio legitimo resolve []", async (_name, read) => {
    await expect(read()).resolves.toEqual([]);
  });

  it.each(countReads)("%s: zero legitimo resolve 0", async (_name, read) => {
    await expect(read()).resolves.toBe(0);
  });

  it("dados reais atravessam (lista mapeada e count)", async () => {
    db.payload = { data: [row], error: null, count: 7 };

    const events = await eventsReadService.getRecentEvents();
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe("Feira do bairro");
    await expect(eventsReadService.getTotalEventsCount()).resolves.toBe(7);
  });
});
