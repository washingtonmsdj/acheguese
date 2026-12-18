import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 305A — gastro-gestor: reordenar categorias nao pode ter sucesso
 * falso nem escrita parcial evitavel. Antes: lista vazia devolvia
 * sucesso, id/ordem duplicados e ordem invalida eram gravados, e so a
 * primeira categoria era conferida — categoria de outro cardapio (ou
 * inexistente no meio da lista) era atualizada/gerava sucesso parcial
 * com as anteriores ja gravadas.
 */

type Result = { data: unknown; error: { message: string } | null };

const state = vi.hoisted(() => ({
  categoryRows: [] as Array<{ id: string; menu_id: string }>,
  categorySelectError: null as { message: string } | null,
  updateResults: [] as Result[],
  updates: 0,
}));

vi.mock("@/integrations/supabase", () => {
  const makeBuilder = (table: string) => {
    let op = "select";
    const builder: Record<string, unknown> = {};
    const chain = (name: string) => () => {
      if (name === "update") op = "update";
      if (name === "insert") op = "insert";
      if (name === "delete") op = "delete";
      return builder;
    };
    for (const name of ["select", "insert", "update", "delete", "eq", "in", "or", "not", "order", "limit", "range"]) {
      builder[name] = chain(name);
    }
    builder.maybeSingle = async (): Promise<Result> => {
      if (table === "menus") return { data: { business_id: "biz-1" }, error: null };
      if (table === "menu_categories") {
        const first = state.categoryRows[0];
        return { data: first ? { menu_id: first.menu_id } : null, error: null };
      }
      return { data: null, error: null };
    };
    builder.single = async (): Promise<Result> => ({ data: null, error: null });
    builder.then = (
      onFulfilled: (v: Result) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) => {
      let result: Result;
      if (table === "menu_categories" && op === "select") {
        result = state.categorySelectError
          ? { data: null, error: state.categorySelectError }
          : { data: state.categoryRows, error: null };
      } else if (op === "update") {
        result = state.updateResults[state.updates] ?? { data: [{ id: "ok" }], error: null };
        state.updates += 1;
      } else {
        result = { data: [], error: null };
      }
      return Promise.resolve(result).then(onFulfilled, onRejected);
    };
    return builder;
  };
  return { supabase: { from: (table: string) => makeBuilder(table) } };
});

vi.mock("@/core/billing/BusinessSubscriptionService", () => ({
  BusinessSubscriptionService: {
    getByBusinessId: async () => ({ data: { plan_tier: "free" }, error: null }),
  },
}));

vi.mock("@/core/billing/services/CatalogService", () => ({
  CatalogService: {
    getPublishedPlanEntitlements: async () => ({
      canUseMenuCategories: true,
      canUseMenuImages: true,
      canManageAvailability: true,
      maxCategories: 5,
      maxMenuItems: 10,
      maxImages: 3,
    }),
  },
}));

import { MenuService } from "../MenuService";

beforeEach(() => {
  state.categoryRows = [
    { id: "cat-1", menu_id: "menu-1" },
    { id: "cat-2", menu_id: "menu-1" },
  ];
  state.categorySelectError = null;
  state.updateResults = [];
  state.updates = 0;
});

describe("MenuService.reorderCategories: sucesso nunca falso", () => {
  it("lista vazia e erro, nao sucesso sem gravar nada", async () => {
    const result = await MenuService.reorderCategories([]);
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.updates).toBe(0);
  });

  it("id duplicado ou ordem duplicada/invalida: erro antes de escrever", async () => {
    for (const updates of [
      [
        { id: "cat-1", display_order: 0 },
        { id: "cat-1", display_order: 1 },
      ],
      [
        { id: "cat-1", display_order: 0 },
        { id: "cat-2", display_order: 0 },
      ],
      [{ id: "cat-1", display_order: -1 }],
      [{ id: "cat-1", display_order: 1.5 }],
      [{ id: "cat-1", display_order: Number.NaN }],
    ]) {
      state.updates = 0;
      const result = await MenuService.reorderCategories(updates);
      expect(result.data).toBeNull();
      expect(result.error).toBeTruthy();
      expect(state.updates).toBe(0);
    }
  });

  it("categorias de cardapios diferentes: erro sem nenhuma escrita", async () => {
    state.categoryRows = [
      { id: "cat-1", menu_id: "menu-1" },
      { id: "cat-2", menu_id: "menu-2" },
    ];
    const result = await MenuService.reorderCategories([
      { id: "cat-1", display_order: 0 },
      { id: "cat-2", display_order: 1 },
    ]);
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.updates).toBe(0);
  });

  it("categoria inexistente/sem permissao no meio: erro sem escrita parcial", async () => {
    state.categoryRows = [{ id: "cat-1", menu_id: "menu-1" }];
    const result = await MenuService.reorderCategories([
      { id: "cat-1", display_order: 0 },
      { id: "cat-x", display_order: 1 },
    ]);
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.updates).toBe(0);
  });

  it("erro ao conferir as categorias bloqueia (erro != lista vazia)", async () => {
    state.categorySelectError = { message: "falha de leitura simulada" };
    const result = await MenuService.reorderCategories([
      { id: "cat-1", display_order: 0 },
      { id: "cat-2", display_order: 1 },
    ]);
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.updates).toBe(0);
  });

  it("reordenacao valida do mesmo cardapio grava e confirma", async () => {
    const result = await MenuService.reorderCategories([
      { id: "cat-2", display_order: 0 },
      { id: "cat-1", display_order: 1 },
    ]);
    expect(result.error).toBeNull();
    expect(result.data).toBe(true);
    expect(state.updates).toBe(2);
  });
});
