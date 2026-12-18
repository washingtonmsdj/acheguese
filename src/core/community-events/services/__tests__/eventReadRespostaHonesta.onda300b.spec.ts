import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 300B (resíduo 287B/288B) — EventReadService: busca sem caractere
// pesquisável não consulta sem filtro (todos os eventos como "resultado
// da busca"); resposta sem linhas/count exato lança, nunca vira
// vazio/total 0 falso. Vazio/zero honesto preservado.

type Payload = {
  data: unknown[] | null;
  error: { message: string } | null;
  count?: number | null;
};

const db = vi.hoisted(() => ({
  payload: { data: [], error: null, count: 0 } as Payload,
  fromCalls: 0,
  orCalls: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      db.fromCalls += 1;
      const chain: Record<string, unknown> = {};
      for (const method of [
        "select",
        "eq",
        "gte",
        "in",
        "limit",
        "lte",
        "not",
        "order",
        "range",
      ]) {
        chain[method] = () => chain;
      }
      chain.or = (filter: string) => {
        db.orCalls.push(filter);
        return chain;
      };
      chain.then = (
        resolve: (value: Payload) => unknown,
        reject: (reason: unknown) => unknown,
      ) => Promise.resolve(db.payload).then(resolve, reject);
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

describe("EventReadService — resposta honesta (onda300b)", () => {
  beforeEach(() => {
    db.payload = { data: [], error: null, count: 0 };
    db.fromCalls = 0;
    db.orCalls = [];
  });

  it.each(["___", "%%%", ";--"])(
    "busca impesquisável %s = página vazia sem consultar",
    async (search) => {
      db.payload = { data: [row], error: null, count: 1 };

      await expect(eventsReadService.getEventsPage({ search })).resolves.toEqual({
        items: [],
        totalCount: 0,
        hasMore: false,
        nextPage: null,
      });
      expect(db.fromCalls).toBe(0);
    },
  );

  it("busca pesquisável consulta com filtro", async () => {
    db.payload = { data: [row], error: null, count: 1 };

    const page = await eventsReadService.getEventsPage({ search: "feira" });

    expect(page.items).toHaveLength(1);
    expect(db.fromCalls).toBe(1);
    expect(db.orCalls.some((filter) => filter.includes("feira"))).toBe(true);
  });

  it("getEventsPage: data nula sem erro rejeita, não vira página vazia", async () => {
    db.payload = { data: null, error: null, count: 0 };

    await expect(eventsReadService.getEventsPage()).rejects.toThrow(
      "sem linhas",
    );
  });

  it.each([null, -1, 1.5])(
    "getEventsPage: count exato inválido (%s) rejeita mesmo com itens",
    async (count) => {
      db.payload = { data: [row], error: null, count };

      await expect(eventsReadService.getEventsPage()).rejects.toThrow(
        "contagem exata",
      );
    },
  );

  it("getEventsStrict: data nula rejeita; vazio honesto resolve []", async () => {
    db.payload = { data: null, error: null };
    await expect(eventsReadService.getEventsStrict()).rejects.toThrow(
      "sem linhas",
    );

    db.payload = { data: [], error: null };
    await expect(eventsReadService.getEventsStrict()).resolves.toEqual([]);
  });

  it("irmãos de lista: data nula rejeita (bounds/organizador/recentes)", async () => {
    db.payload = { data: null, error: null };

    await expect(
      eventsReadService.getByBounds([-40, -13, -38, -12]),
    ).rejects.toThrow("sem linhas");
    await expect(
      eventsReadService.getEventsByOrganizerProfile("perfil-1"),
    ).rejects.toThrow("sem linhas");
    await expect(eventsReadService.getRecentEvents()).rejects.toThrow(
      "sem linhas",
    );
  });

  it("counts: count ausente rejeita; zero honesto resolve 0", async () => {
    db.payload = { data: null, error: null, count: null };
    await expect(eventsReadService.getTotalEventsCount()).rejects.toThrow(
      "contagem exata",
    );
    await expect(
      eventsReadService.getEventsCreatedInPeriod(
        new Date("2026-01-01T00:00:00.000Z"),
        new Date("2026-02-01T00:00:00.000Z"),
      ),
    ).rejects.toThrow("contagem exata");

    db.payload = { data: null, error: null, count: 0 };
    await expect(eventsReadService.getTotalEventsCount()).resolves.toBe(0);
  });
});
