import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 304B (Busca) — bucket events era o irmão restante:
// 1) termo impesquisável ("%%%") sanitizava para "" e a query rodava
//    SEM filtro de texto: todos os eventos voltavam como se casassem.
// 2) busca sensível a acento (sanitize cru), fora do SSOT
//    buildSafeOrILikeFilter dos outros buckets: "sao joao" não achava
//    "São João".
// 3) erro da query virava página vazia (erro = vazio), então o
//    failedBuckets da busca federada nunca sinalizava a falha.

const db = vi.hoisted(() => {
  const state: {
    result: {
      data: unknown[] | null;
      error: { message: string; code?: string } | null;
      count: number | null;
    };
    orFilters: string[];
  } = { result: { data: [], error: null, count: 0 }, orFilters: [] };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "gte", "lte", "order", "range"]) {
    builder[method] = () => builder;
  }
  builder.or = (filter: string) => {
    state.orFilters.push(filter);
    return builder;
  };
  builder.then = (resolve: (value: typeof state.result) => void) =>
    resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));

import { EventReadService } from "@/core/community-events/services/EventReadService";

const service = new EventReadService();

beforeEach(() => {
  db.from.mockClear();
  db.state.result = { data: [], error: null, count: 0 };
  db.state.orFilters = [];
});

describe("busca de eventos: honestidade (onda 304B)", () => {
  it("termo impesquisável falha fechado sem consultar (nunca lista todos)", async () => {
    const page = await service.getEventsPage({ search: "%%%" });
    expect(page).toEqual({
      items: [],
      totalCount: 0,
      hasMore: false,
      nextPage: null,
    });
    expect(db.from).not.toHaveBeenCalled();
  });

  it("termo sem acento gera variante acento-insensível nas 3 colunas", async () => {
    await service.getEventsPage({ search: "sao joao" });
    const textFilter = db.state.orFilters.find((filter) =>
      filter.includes("title.ilike"),
    );
    expect(textFilter).toContain("title.ilike.%sao%");
    expect(textFilter).toContain("title.ilike.%joao%");
    expect(textFilter).toContain("description.ilike.%sao%");
    expect(textFilter).toContain("description.ilike.%joao%");
    expect(textFilter).toContain("location.ilike.%sao%");
    expect(textFilter).toContain("location.ilike.%joao%");
  });

  it("erro da query rejeita, nunca resolve página vazia", async () => {
    db.state.result = {
      data: null,
      error: { message: "events unavailable", code: "XX000" },
      count: null,
    };
    await expect(service.getEventsPage({ search: "festa" })).rejects.toMatchObject({
      message: "events unavailable",
    });
  });

  it("sem busca: listagem idêntica (consulta sem filtro de texto)", async () => {
    const page = await service.getEventsPage({ statuses: ["upcoming"] });
    expect(page.items).toEqual([]);
    expect(db.from).toHaveBeenCalledTimes(1);
    expect(
      db.state.orFilters.some((filter) => filter.includes("title.ilike")),
    ).toBe(false);
  });

  it("vazio real continua página vazia", async () => {
    const page = await service.getEventsPage({ search: "inexistente" });
    expect(page.totalCount).toBe(0);
    expect(page.items).toEqual([]);
  });
});
