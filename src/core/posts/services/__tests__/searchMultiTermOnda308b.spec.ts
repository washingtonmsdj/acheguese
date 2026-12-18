import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 308B — busca federada multi-termo.
// O SSOT buildSafeOrILikeFilter tratava a consulta inteira como frase
// exata (ilike %salao de beleza%): "Salão Beleza Pura" (nome) /
// categoria "beleza" nunca casava, e as próprias sugestões do sistema
// ("salao de beleza", "pedreiro pituba", "comunidade pituba") caíam em
// vazio falso. Perto de mim/mapa/feed já usam multi-termo (todos os
// termos precisam casar, em qualquer campo). O bucket posts nem usava
// o SSOT: ilike de frase no content.

const db = vi.hoisted(() => {
  const state = {
    orCalls: [] as string[],
    ilikeCalls: [] as Array<[string, string]>,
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
  builder.then = (
    resolve: (value: { data: unknown[]; error: null }) => void,
  ) => resolve({ data: [], error: null });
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

import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";
import { searchPublicPosts } from "@/core/posts/services/posts.queries";

beforeEach(() => {
  db.state.orCalls = [];
  db.state.ilikeCalls = [];
  db.from.mockClear();
});

describe("busca multi-termo (onda 308B)", () => {
  it("cada termo precisa casar em algum campo (AND de ORs), com variante de acento por termo", () => {
    expect(
      buildSafeOrILikeFilter(["business_name", "category"], "salao beleza"),
    ).toBe(
      "and(" +
        "or(business_name.ilike.%salao%,business_name.ilike.%s_l__%,category.ilike.%salao%,category.ilike.%s_l__%)," +
        "or(business_name.ilike.%beleza%,business_name.ilike.%b_l_z_%,category.ilike.%beleza%,category.ilike.%b_l_z_%)" +
        ")",
    );
  });

  it("termo único mantém o filtro atual idêntico", () => {
    expect(buildSafeOrILikeFilter(["title", "description"], " feira% ")).toBe(
      "title.ilike.%feira%,title.ilike.%f__r_%,description.ilike.%feira%,description.ilike.%f__r_%",
    );
  });

  it("termo repetido não duplica cláusula; impesquisável segue null (fail-closed)", () => {
    expect(buildSafeOrILikeFilter(["name"], "pituba pituba")).toBe(
      "name.ilike.%pituba%,name.ilike.%p_t_b_%",
    );
    expect(buildSafeOrILikeFilter(["name"], "%%%")).toBeNull();
    expect(buildSafeOrILikeFilter([], "pituba amaralina")).toBeNull();
  });

  it("bucket posts usa o mesmo SSOT multi-termo, sem ilike de frase", async () => {
    await searchPublicPosts("recomendacao encanador");
    expect(db.state.ilikeCalls).toEqual([]);
    expect(db.state.orCalls).toEqual([
      "and(" +
        "or(content.ilike.%recomendacao%,content.ilike.%r___m__d____%)," +
        "or(content.ilike.%encanador%,content.ilike.%______d_r%)" +
        ")",
    ]);
  });

  it("posts: termo impesquisável falha fechado sem consultar", async () => {
    await expect(searchPublicPosts("%%%")).resolves.toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });
});
