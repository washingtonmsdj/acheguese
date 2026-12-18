import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 326B — busca do gestor de cardápio (MenuService.listItems, via
// MenuManagementPage/useMenuItems). Irmão restante de 311B/318B/319B:
// era caminho de busca fora do SSOT buildSafeOrILikeFilter.
// - Termo impesquisável ("%%%") sanitizava para "" e era IGNORADO:
//   todos os itens do menu voltavam como se tivessem casado.
// - Filtro era ilike de frase crua, sensível a acento: "maracuja" não
//   achava "Suco de maracujá" ("Nenhum item encontrado" falso).

const db = vi.hoisted(() => {
  const state = {
    orCalls: [] as string[],
    result: {
      data: [{ id: "item1", category_id: "cat1", name: "Suco de maracujá" }] as unknown[],
      error: null as { message: string } | null,
      count: 1 as number | null,
    },
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit", "range"]) {
    builder[method] = () => builder;
  }
  builder.or = (filter: string) => {
    state.orCalls.push(filter);
    return builder;
  };
  builder.then = (resolve: (value: typeof state.result) => void) =>
    resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/core/billing/BusinessSubscriptionService", () => ({
  BusinessSubscriptionService: {},
}));
vi.mock("@/core/billing/entitlements", () => ({ EntitlementsService: {} }));
vi.mock("@/core/billing/services/CatalogService", () => ({ CatalogService: {} }));
vi.mock("@/core/media", () => ({
  isMediaAssetReference: () => false,
  resolveMediaAssetSource: () => null,
}));

import { MenuService } from "../MenuService";

describe("MenuService.listItems — busca honesta (onda 326B)", () => {
  beforeEach(() => {
    db.state.orCalls = [];
    db.state.result = {
      data: [{ id: "item1", category_id: "cat1", name: "Suco de maracujá" }],
      error: null,
      count: 1,
    };
    db.from.mockClear();
  });

  it("busca sem acento usa o SSOT acento-insensível em nome e descrição", async () => {
    const result = await MenuService.listItems("menu1", "cat1", {
      page: 1,
      pageSize: 20,
      searchQuery: "maracuja",
    });
    expect(result.error).toBeNull();
    expect(db.state.orCalls).toHaveLength(1);
    expect(db.state.orCalls[0]).toContain("name.ilike.%maracuja%");
    expect(db.state.orCalls[0]).toContain("name.ilike.%m_r___j_%");
    expect(db.state.orCalls[0]).toContain("description.ilike.%m_r___j_%");
  });

  it("termo impesquisável falha fechado sem consultar, nunca lista tudo", async () => {
    const result = await MenuService.listItems("menu1", "cat1", {
      page: 1,
      pageSize: 20,
      searchQuery: "%%%",
    });
    expect(result.error).toBeNull();
    expect(result.data).toEqual([]);
    expect(result.meta?.totalCount).toBe(0);
    expect(db.from).not.toHaveBeenCalled();
  });

  it("sem busca (ou só espaços) lista idêntico, sem filtro de texto", async () => {
    const result = await MenuService.listItems("menu1", "cat1", {
      page: 1,
      pageSize: 20,
      searchQuery: "   ",
    });
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(db.state.orCalls).toEqual([]);
  });

  it("erro da query não vira vazio", async () => {
    db.state.result = { data: [], error: { message: "boom" }, count: null };
    const result = await MenuService.listItems("menu1", "cat1", {
      page: 1,
      pageSize: 20,
      searchQuery: "maracuja",
    });
    expect(result.data).toBeNull();
    expect(result.error).toContain("boom");
  });
});
