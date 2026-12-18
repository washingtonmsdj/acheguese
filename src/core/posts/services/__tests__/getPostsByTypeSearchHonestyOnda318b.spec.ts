import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 318B — busca textual de getPostsByType (posts por tipo, ex.:
// caronas ride_share via useCommunityPosts). Residual da 308B: era o
// único caminho de busca de posts fora do SSOT buildSafeOrILikeFilter.
// - Termo impesquisável ("%%%") sanitizava para null e era IGNORADO:
//   todos os posts do tipo voltavam como se tivessem casado.
// - Filtro era ilike de frase crua num campo só, sem a variante
//   acento-insensível/multi-termo do SSOT dos outros buckets.

const db = vi.hoisted(() => {
  const state = {
    orCalls: [] as string[],
    ilikeCalls: [] as Array<[string, string]>,
    result: { data: [{ id: "p1" }] as unknown[], error: null as unknown },
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit", "range"]) {
    builder[method] = () => builder;
  }
  builder.or = (filter: string) => {
    state.orCalls.push(filter);
    return builder;
  };
  builder.ilike = (column: string, value: string) => {
    state.ilikeCalls.push([column, value]);
    return builder;
  };
  builder.then = (resolve: (value: typeof state.result) => void) =>
    resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: db.from },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));

import { getPostsByType } from "@/core/posts/services/posts.queries";

beforeEach(() => {
  db.state.orCalls = [];
  db.state.ilikeCalls = [];
  db.state.result = { data: [{ id: "p1" }], error: null };
  db.from.mockClear();
});

describe("getPostsByType busca honesta (onda 318B)", () => {
  it("termo impesquisável falha fechado: [] sem consultar, nunca lista o tipo inteiro", async () => {
    await expect(
      getPostsByType("ride_share", { search: "%%%" }),
    ).resolves.toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });

  it("busca válida usa o SSOT acento-insensível no content (sem ilike cru)", async () => {
    await getPostsByType("ride_share", { search: "transporte" });
    expect(db.state.ilikeCalls).toEqual([]);
    expect(db.state.orCalls).toContain(
      "content.ilike.%transporte%,content.ilike.%tr__sp_rt_%",
    );
  });

  it("sem busca ou só espaços: listagem do tipo intacta, sem filtro de texto", async () => {
    await expect(getPostsByType("ride_share")).resolves.toHaveLength(1);
    await expect(
      getPostsByType("ride_share", { search: "   " }),
    ).resolves.toHaveLength(1);
    expect(db.state.ilikeCalls).toEqual([]);
    // Só o or() de tipo do ride_share, nenhum filtro textual.
    expect(
      db.state.orCalls.every((call) => !call.includes("content.ilike")),
    ).toBe(
      true,
    );
  });

  it("erro da query continua rejeitando (erro != vazio)", async () => {
    db.state.result = {
      data: null as unknown as unknown[],
      error: { message: "posts unavailable", code: "XX000" },
    };
    await expect(
      getPostsByType("ride_share", { search: "transporte" }),
    ).rejects.toThrow("posts unavailable");
  });
});
