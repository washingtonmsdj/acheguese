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

import {
  validateMenuAddonNumbers,
  validateMenuItemNumbers,
  validateMenuVariationNumbers,
} from "@/core/business/services/menuItemNumbers";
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
 * Onda 25 — a escrita do cardapio julga os numeros antes do banco.
 *
 * As ondas 3–24 fecharam a acessibilidade do modulo e a escrita do
 * perfil (onda 24). Ninguem tinha julgado a ESCRITA DO CARDAPIO:
 * `MenuService.createItem`/`updateItem` gravavam `base_price` cru,
 * `createVariation` gravava `price_adjustment` cru e `createAddon`
 * gravava `price`/`max_quantity` crus.
 *
 * O contrato do banco (migration 20260418040000): `base_price` e
 * `price` sao DECIMAL(10,2) NOT NULL com CHECK >= 0 — negativo so
 * morria no erro cru da constraint (em ingles) e NaN GRAVA (o numeric
 * do Postgres aceita NaN e NaN >= 0 passa no CHECK), virando o preco
 * envenenado que a jornada do cliente precisou barrar no carrinho
 * (clientes onda 20) e na ordenacao (clientes onda 23).
 * `preparation_time` e `max_quantity` sao INTEGER com CHECK > 0 —
 * fracionario era arredondado em silencio pelo cast. O
 * `price_adjustment` nao tem CHECK e negativo e desconto legitimo
 * por desenho (a propria migration diz) — o juiz dele e so finitude.
 *
 * Correcao: puros de `menuItemNumbers.ts` chamados nas quatro
 * escritas antes de qualquer ida ao banco — dinheiro finito >= 0
 * (zero provado vale), inteiros > 0, ajuste finito de qualquer sinal.
 */

const MENU_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";
const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";

describe("validateMenuItemNumbers (puros)", () => {
  it("aceita preco valido, incluindo zero provado, e tempo valido", () => {
    expect(
      validateMenuItemNumbers({ price: 0 }, { priceRequired: true }),
    ).toBeNull();
    expect(
      validateMenuItemNumbers(
        { price: 19.9, preparation_time_min: 30 },
        { priceRequired: true },
      ),
    ).toBeNull();
  });

  it("no create, preco ausente, NaN, infinito, negativo ou de tipo errado e recusado", () => {
    expect(validateMenuItemNumbers({}, { priceRequired: true })).toMatch(/preço do item/i);
    expect(
      validateMenuItemNumbers({ price: null }, { priceRequired: true }),
    ).toMatch(/preço do item/i);
    expect(
      validateMenuItemNumbers({ price: Number.NaN }, { priceRequired: true }),
    ).toMatch(/preço do item/i);
    expect(
      validateMenuItemNumbers(
        { price: Number.POSITIVE_INFINITY },
        { priceRequired: true },
      ),
    ).toMatch(/preço do item/i);
    expect(
      validateMenuItemNumbers({ price: -1 }, { priceRequired: true }),
    ).toMatch(/preço do item/i);
    expect(
      validateMenuItemNumbers(
        { price: "19.90" as unknown as number },
        { priceRequired: true },
      ),
    ).toMatch(/preço do item/i);
  });

  it("no update, preco ausente nao e julgado; null e sujo sao recusados", () => {
    expect(validateMenuItemNumbers({}, { priceRequired: false })).toBeNull();
    expect(
      validateMenuItemNumbers({ price: null }, { priceRequired: false }),
    ).toMatch(/preço do item/i);
    expect(
      validateMenuItemNumbers({ price: -5 }, { priceRequired: false }),
    ).toMatch(/preço do item/i);
    expect(
      validateMenuItemNumbers({ price: 12.5 }, { priceRequired: false }),
    ).toBeNull();
  });

  it("tempo de preparo: ausente/null nao julga; 0, negativo, fracionario e NaN recusam", () => {
    expect(
      validateMenuItemNumbers({ price: 10 }, { priceRequired: true }),
    ).toBeNull();
    expect(
      validateMenuItemNumbers(
        { price: 10, preparation_time_min: null },
        { priceRequired: true },
      ),
    ).toBeNull();
    expect(
      validateMenuItemNumbers(
        { price: 10, preparation_time_min: 0 },
        { priceRequired: true },
      ),
    ).toMatch(/tempo de preparo/i);
    expect(
      validateMenuItemNumbers(
        { price: 10, preparation_time_min: -5 },
        { priceRequired: true },
      ),
    ).toMatch(/tempo de preparo/i);
    expect(
      validateMenuItemNumbers(
        { price: 10, preparation_time_min: 12.5 },
        { priceRequired: true },
      ),
    ).toMatch(/tempo de preparo/i);
    expect(
      validateMenuItemNumbers(
        { price: 10, preparation_time_min: Number.NaN },
        { priceRequired: true },
      ),
    ).toMatch(/tempo de preparo/i);
  });
});

describe("validateMenuVariationNumbers (puros)", () => {
  it("aceita ajuste finito de qualquer sinal (negativo e desconto legitimo)", () => {
    expect(validateMenuVariationNumbers({ price_adjustment: 0 })).toBeNull();
    expect(validateMenuVariationNumbers({ price_adjustment: 7.5 })).toBeNull();
    expect(validateMenuVariationNumbers({ price_adjustment: -5 })).toBeNull();
  });

  it("recusa ajuste ausente, NaN, infinito ou de tipo errado", () => {
    expect(validateMenuVariationNumbers({})).toMatch(/ajuste de preço/i);
    expect(validateMenuVariationNumbers({ price_adjustment: null })).toMatch(
      /ajuste de preço/i,
    );
    expect(
      validateMenuVariationNumbers({ price_adjustment: Number.NaN }),
    ).toMatch(/ajuste de preço/i);
    expect(
      validateMenuVariationNumbers({
        price_adjustment: Number.POSITIVE_INFINITY,
      }),
    ).toMatch(/ajuste de preço/i);
    expect(
      validateMenuVariationNumbers({
        price_adjustment: "5" as unknown as number,
      }),
    ).toMatch(/ajuste de preço/i);
  });
});

describe("validateMenuAddonNumbers (puros)", () => {
  it("aceita preco valido (incl. zero) e quantidade valida ou ausente", () => {
    expect(validateMenuAddonNumbers({ price: 0 })).toBeNull();
    expect(validateMenuAddonNumbers({ price: 4.5, max_quantity: 3 })).toBeNull();
    expect(validateMenuAddonNumbers({ price: 4.5, max_quantity: null })).toBeNull();
  });

  it("recusa preco NaN, negativo ou ausente", () => {
    expect(validateMenuAddonNumbers({ price: Number.NaN })).toMatch(/preço do adicional/i);
    expect(validateMenuAddonNumbers({ price: -2 })).toMatch(/preço do adicional/i);
    expect(validateMenuAddonNumbers({})).toMatch(/preço do adicional/i);
  });

  it("recusa quantidade maxima nao inteira ou nao positiva", () => {
    expect(validateMenuAddonNumbers({ price: 4.5, max_quantity: 0 })).toMatch(
      /quantidade máxima/i,
    );
    expect(validateMenuAddonNumbers({ price: 4.5, max_quantity: -2 })).toMatch(
      /quantidade máxima/i,
    );
    expect(validateMenuAddonNumbers({ price: 4.5, max_quantity: 1.5 })).toMatch(
      /quantidade máxima/i,
    );
  });
});

describe("MenuService — portao antes do banco", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createItem com preco NaN devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createItem({
      menu_id: MENU_ID,
      name: "Pizza",
      price: Number.NaN,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/preço do item/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updateItem com preco negativo devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.updateItem(ITEM_ID, { price: -5 });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/preço do item/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updateItem com tempo de preparo fracionario devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.updateItem(ITEM_ID, {
      preparation_time_min: 12.5,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/tempo de preparo/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createVariation com ajuste NaN devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createVariation({
      item_id: ITEM_ID,
      name: "Grande",
      price_adjustment: Number.NaN,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/ajuste de preço/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createAddon com preco negativo devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createAddon({
      item_id: ITEM_ID,
      name: "Bacon extra",
      price: -2,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/preço do adicional/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createAddon com quantidade maxima zero devolve erro em PT e nao toca o banco", async () => {
    const result = await MenuService.createAddon({
      item_id: ITEM_ID,
      name: "Bacon extra",
      price: 4.5,
      max_quantity: 0,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/quantidade máxima/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createAddon valido chega ao banco com os numeros provados", async () => {
    const addonRow = {
      id: "addon-1",
      item_id: ITEM_ID,
      name: "Bacon extra",
      description: null,
      price: 4.5,
      max_quantity: 3,
      is_available: true,
      display_order: 0,
    };

    const makeBuilder = (terminal: Record<string, unknown>) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "insert", "update", "delete", "eq", "in", "or", "not", "order", "limit", "range"]) {
        builder[method] = vi.fn(() => builder);
      }
      Object.assign(builder, terminal);
      return builder;
    };

    const itemBuilder = makeBuilder({
      maybeSingle: vi.fn(async () => ({
        data: {
          id: ITEM_ID,
          image_url: null,
          menu_categories: { menu_id: MENU_ID },
        },
        error: null,
      })),
    });
    const menuBuilder = makeBuilder({
      maybeSingle: vi.fn(async () => ({
        data: { business_id: BUSINESS_ID },
        error: null,
      })),
    });
    const addonBuilder = makeBuilder({
      single: vi.fn(async () => ({ data: addonRow, error: null })),
    });

    mocks.from.mockImplementation((table: string) => {
      if (table === "menu_items") return itemBuilder;
      if (table === "menus") return menuBuilder;
      if (table === "menu_item_addons") return addonBuilder;
      throw new Error(`tabela inesperada: ${table}`);
    });

    const result = await MenuService.createAddon({
      item_id: ITEM_ID,
      name: "Bacon extra",
      price: 4.5,
      max_quantity: 3,
    });

    expect(result.error).toBeNull();
    expect(result.data).toEqual(addonRow);
    const insertArg = (addonBuilder.insert as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as Record<string, unknown>;
    expect(insertArg.price).toBe(4.5);
    expect(insertArg.max_quantity).toBe(3);
  });

  it("fiacao: as quatro escritas chamam os validadores", async () => {
    const source = await readSource();
    const createItemBlock = source.slice(
      source.indexOf("async createItem"),
      source.indexOf("async updateItem"),
    );
    const updateItemBlock = source.slice(
      source.indexOf("async updateItem"),
      source.indexOf("async deleteItem"),
    );
    const createVariationBlock = source.slice(
      source.indexOf("async createVariation"),
      source.indexOf("async deleteVariation"),
    );
    const createAddonBlock = source.slice(
      source.indexOf("async createAddon"),
      source.indexOf("async deleteAddon"),
    );
    expect(createItemBlock).toContain(
      "validateMenuItemNumbers(input, { priceRequired: true })",
    );
    expect(updateItemBlock).toContain(
      "validateMenuItemNumbers(input, { priceRequired: false })",
    );
    expect(createVariationBlock).toContain("validateMenuVariationNumbers(input)");
    expect(createAddonBlock).toContain("validateMenuAddonNumbers(input)");
  });
});
