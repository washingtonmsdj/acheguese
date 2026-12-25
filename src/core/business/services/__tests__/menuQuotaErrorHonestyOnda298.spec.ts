import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 298A — gastro-gestor: contagem de quota do plano nao pode falhar
 * aberta. Erro (ou count ausente) na leitura de categorias/itens/imagens
 * virava 0/[] e o gestor criava alem do limite do plano; em listItems o
 * mesmo erro virava cardapio vazio falso. Erro != zero, erro != vazio.
 */

type Result = { data: unknown; error: { message: string } | null; count?: number | null };

const state = vi.hoisted(() => ({
  handler: (_table: string, _op: string, _selectOpts: unknown): Result => ({
    data: null,
    error: null,
    count: null,
  }),
  inserts: [] as string[],
}));

vi.mock("@/integrations/supabase", () => {
  const makeBuilder = (table: string) => {
    let op = "select";
    let selectOpts: unknown;
    const builder: Record<string, unknown> = {};
    const chain = (name: string) => (...args: unknown[]) => {
      if (name === "insert") {
        op = "insert";
        state.inserts.push(table);
      }
      if (name === "update") op = "update";
      if (name === "delete") op = "delete";
      if (name === "select") selectOpts = args[1];
      return builder;
    };
    for (const name of ["select", "insert", "update", "delete", "eq", "in", "or", "not", "order", "limit", "range"]) {
      builder[name] = chain(name);
    }
    builder.maybeSingle = async () => state.handler(table, "maybeSingle", selectOpts);
    builder.single = async () => state.handler(table, "single", selectOpts);
    builder.then = (
      onFulfilled: (v: Result) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) => Promise.resolve(state.handler(table, op, selectOpts)).then(onFulfilled, onRejected);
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

const MENU = "menu-1";
const boom = { message: "falha de leitura simulada" };

function baseHandler(overrides: (table: string, op: string, opts: unknown) => Result | null) {
  state.handler = (table, op, opts) => {
    const custom = overrides(table, op, opts);
    if (custom) return custom;
    if (table === "menus" && op === "maybeSingle") {
      return { data: { business_id: "biz-1" }, error: null };
    }
    if (table === "menu_categories" && op === "select") {
      // listCategoryIds (range) ou count (head)
      const isCount = Boolean((opts as { head?: boolean } | undefined)?.head);
      return isCount
        ? { data: null, error: null, count: 1 }
        : { data: [{ id: "cat-1" }], error: null };
    }
    if (table === "menu_items" && op === "select") {
      return { data: null, error: null, count: 1 };
    }
    if (op === "single") {
      return {
        data: { id: "novo-1", menu_id: MENU, category_id: "cat-1", name: "X", display_order: 0, is_available: true },
        error: null,
      };
    }
    return { data: [], error: null, count: 0 };
  };
}

beforeEach(() => {
  state.inserts = [];
});

describe("MenuService quota/listagem: erro de leitura nao vira zero nem vazio", () => {
  it("createCategory: erro na contagem bloqueia (sem insert), nao assume 0", async () => {
    baseHandler((table, op, opts) =>
      table === "menu_categories" && op === "select" && (opts as { head?: boolean })?.head
        ? { data: null, error: boom, count: null }
        : null,
    );
    const result = await MenuService.createCategory({ menu_id: MENU, name: "Lanches" });
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.inserts).toEqual([]);
  });

  it("createCategory: count ausente sem erro tambem bloqueia (desconhecido != 0)", async () => {
    baseHandler((table, op, opts) =>
      table === "menu_categories" && op === "select" && (opts as { head?: boolean })?.head
        ? { data: null, error: null, count: null }
        : null,
    );
    const result = await MenuService.createCategory({ menu_id: MENU, name: "Lanches" });
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.inserts).toEqual([]);
  });

  it("createItem: erro na contagem de itens bloqueia (sem insert)", async () => {
    baseHandler((table, op) =>
      table === "menu_items" && op === "select"
        ? { data: null, error: boom, count: null }
        : null,
    );
    const result = await MenuService.createItem({
      menu_id: MENU,
      category_id: "cat-1",
      name: "Burger",
      price: 25,
    });
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.inserts).toEqual([]);
  });

  it("listItems: erro ao listar categorias e erro, nao cardapio vazio", async () => {
    baseHandler((table, op) =>
      table === "menu_categories" && op === "select"
        ? { data: null, error: boom }
        : null,
    );
    const result = await MenuService.listItems(MENU);
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it("caminho feliz preservado: contagem ok abaixo do limite cria categoria", async () => {
    baseHandler(() => null);
    const result = await MenuService.createCategory({ menu_id: MENU, name: "Lanches" });
    expect(result.error).toBeNull();
    expect(result.data?.id).toBe("novo-1");
    expect(state.inserts).toEqual(["menu_categories"]);
  });
});
