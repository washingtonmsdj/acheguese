import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 287B — getEventsPage erro != vazio: falha de leitura propaga,
// nunca vira página vazia/total 0 ("nenhum evento" falso). Página vazia
// só quando a consulta responde vazia.

type Payload = {
  data: unknown[] | null;
  error: { message: string } | null;
  count?: number | null;
};

const db = vi.hoisted(() => ({
  payload: { data: [], error: null, count: 0 } as Payload,
  rejection: null as Error | null,
  rangeCalls: [] as Array<[number, number]>,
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
      ]) {
        chain[method] = () => chain;
      }
      chain.range = (from: number, to: number) => {
        db.rangeCalls.push([from, to]);
        return chain;
      };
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

describe("getEventsPage — erro != vazio (onda287b)", () => {
  beforeEach(() => {
    db.payload = { data: [], error: null, count: 0 };
    db.rejection = null;
    db.rangeCalls = [];
  });

  it("erro do banco propaga, nao vira pagina vazia", async () => {
    db.payload = { data: null, error: { message: "permission denied" }, count: null };

    await expect(eventsReadService.getEventsPage()).rejects.toEqual({
      message: "permission denied",
    });
  });

  it("falha de transporte (rejeicao) propaga", async () => {
    db.rejection = new Error("network down");

    await expect(
      eventsReadService.getEventsPage({ statuses: ["upcoming", "ongoing"] }),
    ).rejects.toThrow("network down");
  });

  it("vazio legitimo resolve pagina vazia sem hasMore", async () => {
    await expect(eventsReadService.getEventsPage()).resolves.toEqual({
      items: [],
      totalCount: 0,
      hasMore: false,
      nextPage: null,
    });
  });

  it("itens + count sustentam hasMore/nextPage", async () => {
    db.payload = { data: [row], error: null, count: 5 };

    const page = await eventsReadService.getEventsPage({ page: 0, pageSize: 1 });

    expect(page.items).toHaveLength(1);
    expect(page.items[0].title).toBe("Feira do bairro");
    expect(page.totalCount).toBe(5);
    expect(page.hasMore).toBe(true);
    expect(page.nextPage).toBe(1);
    expect(db.rangeCalls).toEqual([[0, 0]]);
  });

  it("page/pageSize nao-finitos nao entram crus na query", async () => {
    await eventsReadService.getEventsPage({
      page: Number.NaN,
      pageSize: Number.NaN,
    });
    expect(db.rangeCalls).toEqual([[0, 11]]);

    db.rangeCalls = [];
    await eventsReadService.getEventsPage({ page: -2, pageSize: 999 });
    expect(db.rangeCalls).toEqual([[0, 49]]);
  });
});
