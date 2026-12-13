import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: mocks.from,
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/core/billing/BusinessSubscriptionService", () => ({
  BusinessSubscriptionService: {
    getByBusinessId: vi.fn(async () => ({ data: { plan_tier: "free" }, error: null })),
  },
}));

vi.mock("@/core/billing/services/CatalogService", () => ({
  CatalogService: {
    getPublishedPlanEntitlements: vi.fn(async () => null),
  },
}));

vi.mock("@/core/billing/entitlements", () => ({
  EntitlementsService: {
    getAll: vi.fn(() => ({
      canUseMenuCategories: true,
      canUseMenuImages: true,
      canUseMenuVariations: true,
      canUseMenuAddons: true,
      canManageAvailability: true,
      maxMenuItems: null,
      maxImages: null,
    })),
  },
}));

vi.mock("@/core/media", () => ({
  isMediaAssetReference: vi.fn(() => false),
  resolveMediaAssetSource: vi.fn((value: unknown) =>
    typeof value === "string" ? value : null,
  ),
}));

import { validateMenuItemMetadataNumbers } from "@/core/business/services/menuItemNumbers";
import { MenuService } from "@/core/business/services/MenuService";

const readSource = async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  return readFileSync(
    resolve(process.cwd(), "src/core/business/services/MenuService.ts"),
    "utf8",
  );
};

/**
 * Onda 26 — a escrita do cardapio julga os numeros de metadata.
 *
 * A onda 25 fechou preco/tempo/ajuste/preco de adicional. Restavam os
 * quatro numeros que chegam por fora dessas colunas: `calories` e
 * `spicy_level` vem pelo registro solto `nutritional_info` e
 * `stock_quantity`/`stock_alert_threshold` vao pro `metadata` jsonb.
 *
 * O contrato: `calories` e INTEGER com CHECK >= 0 e `spicy_level` e
 * INTEGER com CHECK BETWEEN 1 AND 5 (migration 20260418040000),
 * anulaveis. No create, a guarda parcial de finitude deixava passar
 * negativo (erro cru da constraint, em ingles) e fracionario (o cast
 * pra INTEGER arredondava em silencio) e convertia NaN em null em
 * silencio; no update os dois iam crus. Estoque e limite nao tem
 * coluna nem CHECK: o contrato e o do proprio modulo (ItemForm.model
 * declara int >= 0; ItemCard le 0 como esgotado e > 0 ate o limite
 * como alerta; o filtro de disponibilidade compara o texto
 * `metadata->>stock_quantity` com '0', entao estoque negativo fingia
 * estoque e fracionario/tipo errado gravava cru no jsonb).
 *
 * Correcao: `validateMenuItemMetadataNumbers` chamado em createItem
 * e updateItem antes de qualquer ida ao banco. Campo ausente ou null
 * nao e julgado (colunas anulaveis; null no estoque = sem controle);
 * valor presente precisa ser provado: calorias inteiro >= 0,
 * picancia inteiro de 1 a 5, estoque e limite inteiros >= 0.
 */

const MENU_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";
const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "44444444-4444-4444-8444-444444444444";

describe("validateMenuItemMetadataNumbers (puros)", () => {
  it("aceita valores validos dos quatro campos, incluindo zeros provados", () => {
    expect(
      validateMenuItemMetadataNumbers({
        nutritional_info: { calories: 0, spicy_level: 1 },
        stock_quantity: 0,
        stock_alert_threshold: 0,
      }),
    ).toBeNull();
    expect(
      validateMenuItemMetadataNumbers({
        nutritional_info: { calories: 350, spicy_level: 5 },
        stock_quantity: 12,
        stock_alert_threshold: 3,
      }),
    ).toBeNull();
  });

  it("ausente ou null nao e julgado (anulavel por desenho)", () => {
    expect(validateMenuItemMetadataNumbers({})).toBeNull();
    expect(validateMenuItemMetadataNumbers({ nutritional_info: null })).toBeNull();
    expect(
      validateMenuItemMetadataNumbers({
        nutritional_info: { calories: null, spicy_level: null },
        stock_quantity: null,
        stock_alert_threshold: null,
      }),
    ).toBeNull();
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { is_vegan: true } }),
    ).toBeNull();
  });

  it("calorias: negativo, fracionario, NaN ou tipo errado sao recusados", () => {
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { calories: -10 } }),
    ).toMatch(/calorias/i);
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { calories: 250.5 } }),
    ).toMatch(/calorias/i);
    expect(
      validateMenuItemMetadataNumbers({
        nutritional_info: { calories: Number.NaN },
      }),
    ).toMatch(/calorias/i);
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { calories: "300" } }),
    ).toMatch(/calorias/i);
  });

  it("picancia: fora de 1..5, fracionaria, NaN ou tipo errado sao recusados", () => {
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { spicy_level: 0 } }),
    ).toMatch(/picância/i);
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { spicy_level: 6 } }),
    ).toMatch(/picância/i);
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { spicy_level: 3.5 } }),
    ).toMatch(/picância/i);
    expect(
      validateMenuItemMetadataNumbers({
        nutritional_info: { spicy_level: Number.NaN },
      }),
    ).toMatch(/picância/i);
    expect(
      validateMenuItemMetadataNumbers({ nutritional_info: { spicy_level: "3" } }),
    ).toMatch(/picância/i);
  });

  it("estoque: negativo, fracionario, NaN ou tipo errado sao recusados", () => {
    expect(validateMenuItemMetadataNumbers({ stock_quantity: -1 })).toMatch(
      /quantidade em estoque/i,
    );
    expect(validateMenuItemMetadataNumbers({ stock_quantity: 2.5 })).toMatch(
      /quantidade em estoque/i,
    );
    expect(
      validateMenuItemMetadataNumbers({ stock_quantity: Number.NaN }),
    ).toMatch(/quantidade em estoque/i);
    expect(validateMenuItemMetadataNumbers({ stock_quantity: "5" })).toMatch(
      /quantidade em estoque/i,
    );
  });

  it("limite de alerta: negativo, fracionario ou NaN sao recusados", () => {
    expect(validateMenuItemMetadataNumbers({ stock_alert_threshold: -1 })).toMatch(
      /limite de alerta de estoque/i,
    );
    expect(validateMenuItemMetadataNumbers({ stock_alert_threshold: 1.5 })).toMatch(
      /limite de alerta de estoque/i,
    );
    expect(
      validateMenuItemMetadataNumbers({
        stock_alert_threshold: Number.NaN,
      }),
    ).toMatch(/limite de alerta de estoque/i);
  });
});

describe("MenuService — portao de metadata antes do banco", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createItem com calorias negativas devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createItem({
      menu_id: MENU_ID,
      name: "Pizza",
      price: 30,
      nutritional_info: { calories: -10 },
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/calorias/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createItem com picancia fora da faixa devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createItem({
      menu_id: MENU_ID,
      name: "Pizza",
      price: 30,
      nutritional_info: { spicy_level: 9 },
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/picância/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createItem com estoque negativo devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createItem({
      menu_id: MENU_ID,
      name: "Pizza",
      price: 30,
      stock_quantity: -3,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/quantidade em estoque/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createItem com limite de alerta fracionario devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createItem({
      menu_id: MENU_ID,
      name: "Pizza",
      price: 30,
      stock_alert_threshold: 1.5,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/limite de alerta de estoque/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updateItem com calorias de tipo errado devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.updateItem(ITEM_ID, {
      nutritional_info: { calories: "300" },
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/calorias/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updateItem com picancia zero devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.updateItem(ITEM_ID, {
      nutritional_info: { spicy_level: 0 },
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/picância/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updateItem com estoque NaN devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.updateItem(ITEM_ID, {
      stock_quantity: Number.NaN,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/quantidade em estoque/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createItem valido chega ao banco com a metadata provada", async () => {
    const itemRow = {
      id: ITEM_ID,
      menu_id: MENU_ID,
      category_id: CATEGORY_ID,
      name: "Pizza",
      description: null,
      base_price: 30,
      image_url: null,
      preparation_time: null,
      calories: 350,
      spicy_level: 3,
      is_available: true,
      is_featured: false,
      display_order: 0,
      metadata: { stock_quantity: 10, stock_alert_threshold: 2 },
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const makeBuilder = (terminal: Record<string, unknown>) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "insert", "update", "delete", "eq", "in", "or", "not", "order", "limit", "range"]) {
        builder[method] = vi.fn(() => builder);
      }
      Object.assign(builder, terminal);
      return builder;
    };

    const menuBuilder = makeBuilder({
      maybeSingle: vi.fn(async () => ({
        data: { business_id: BUSINESS_ID },
        error: null,
      })),
    });
    const itemBuilder = makeBuilder({
      single: vi.fn(async () => ({ data: itemRow, error: null })),
    });

    mocks.from.mockImplementation((table: string) => {
      if (table === "menus") return menuBuilder;
      if (table === "menu_items") return itemBuilder;
      throw new Error(`tabela inesperada: ${table}`);
    });

    const result = await MenuService.createItem({
      menu_id: MENU_ID,
      category_id: CATEGORY_ID,
      name: "Pizza",
      price: 30,
      nutritional_info: { calories: 350, spicy_level: 3 },
      stock_quantity: 10,
      stock_alert_threshold: 2,
    });

    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(ITEM_ID);
    const insertArg = (itemBuilder.insert as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as Record<string, unknown>;
    expect(insertArg.calories).toBe(350);
    expect(insertArg.spicy_level).toBe(3);
    expect(insertArg.metadata).toMatchObject({
      stock_quantity: 10,
      stock_alert_threshold: 2,
    });
  });

  it("fiacao: createItem e updateItem chamam o validador de metadata", async () => {
    const source = await readSource();
    const createItemBlock = source.slice(
      source.indexOf("async createItem"),
      source.indexOf("async updateItem"),
    );
    const updateItemBlock = source.slice(
      source.indexOf("async updateItem"),
      source.indexOf("async deleteItem"),
    );
    expect(createItemBlock).toContain("validateMenuItemMetadataNumbers(input)");
    expect(updateItemBlock).toContain("validateMenuItemMetadataNumbers(input)");
  });
});
