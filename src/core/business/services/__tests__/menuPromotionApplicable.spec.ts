import { describe, expect, it } from "vitest";
import {
  mapMenuPromotionRow,
  planApplicableItemsSync,
  promotionAppliesToItem,
} from "../menuPromotionApplicable";
import type { MenuPromotion } from "../../types/gastronomyMenu";

const ITEM_A = "22222222-2222-4222-8222-222222222222";
const ITEM_B = "33333333-3333-4333-8333-333333333333";
const LEGACY_INVALID = "44444444-4444-4444-8444-444444444444";

const baseRow = {
  id: "11111111-1111-4111-8111-111111111111",
  business_id: "55555555-5555-4555-8555-555555555555",
  title: "Pizza em dobro",
  discount_type: "percentage" as const,
  discount_value: 20,
  rules: {},
  valid_from: "2026-12-01T00:00:00.000Z",
  valid_until: "2026-12-31T23:59:59.000Z",
  is_active: true,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-01T00:00:00.000Z",
};

describe("mapMenuPromotionRow", () => {
  it("all com juncao vazia vale para todos", () => {
    const promo = mapMenuPromotionRow({
      ...baseRow,
      applicable_scope: "all",
      applicable_items: [],
      menu_promotion_items: [],
    });
    expect(promo?.applicable_scope).toBe("all");
    expect(promo && promotionAppliesToItem(promo, ITEM_A)).toBe(true);
  });

  it("selected vazio vale para nenhum, nunca vira all", () => {
    const promo = mapMenuPromotionRow({
      ...baseRow,
      applicable_scope: "selected",
      applicable_items: [],
      menu_promotion_items: [],
    });
    expect(promo && promotionAppliesToItem(promo, ITEM_A)).toBe(false);
  });

  it("selected usa a juncao e ignora id legado divergente do cache", () => {
    const promo = mapMenuPromotionRow({
      ...baseRow,
      applicable_scope: "selected",
      applicable_items: [ITEM_A, LEGACY_INVALID],
      menu_promotion_items: [{ menu_item_id: ITEM_A }],
    });
    expect(promo?.applicable_items).toEqual([ITEM_A]);
    expect(promo && promotionAppliesToItem(promo, LEGACY_INVALID)).toBe(false);
  });

  it("all com linhas na juncao e divergencia: reprova", () => {
    expect(
      mapMenuPromotionRow({
        ...baseRow,
        applicable_scope: "all",
        menu_promotion_items: [{ menu_item_id: ITEM_A }],
      }),
    ).toBeNull();
  });

  it("scope ausente/invalido ou juncao malformada reprova", () => {
    expect(mapMenuPromotionRow({ ...baseRow })).toBeNull();
    expect(
      mapMenuPromotionRow({ ...baseRow, applicable_scope: "todos" }),
    ).toBeNull();
    expect(
      mapMenuPromotionRow({
        ...baseRow,
        applicable_scope: "selected",
        menu_promotion_items: [{ menu_item_id: "pizza" }],
      }),
    ).toBeNull();
  });
});

describe("planApplicableItemsSync", () => {
  it("selected: estreita, apaga removidos, insere novos", () => {
    expect(
      planApplicableItemsSync({
        existingItemIds: [ITEM_A, ITEM_B],
        scope: "selected",
        desiredItemIds: [ITEM_B],
      }),
    ).toEqual({
      firstScope: "selected",
      deleteItemIds: [ITEM_A],
      insertItemIds: [],
      finalScope: "selected",
    });
  });

  it("all: esvazia a juncao antes do scope final all", () => {
    const plan = planApplicableItemsSync({
      existingItemIds: [ITEM_A],
      scope: "all",
      desiredItemIds: [],
    });
    expect(plan.firstScope).toBe("selected");
    expect(plan.deleteItemIds).toEqual([ITEM_A]);
    expect(plan.insertItemIds).toEqual([]);
    expect(plan.finalScope).toBe("all");
  });

  it("selected vazio a partir de all nao insere nada", () => {
    const plan = planApplicableItemsSync({
      existingItemIds: [],
      scope: "selected",
      desiredItemIds: [],
    });
    expect(plan).toEqual({
      firstScope: "selected",
      deleteItemIds: [],
      insertItemIds: [],
      finalScope: "selected",
    });
  });
});

describe("promotionAppliesToItem", () => {
  const selected: Pick<MenuPromotion, "applicable_scope" | "applicable_items"> =
    { applicable_scope: "selected", applicable_items: [ITEM_A] };
  it("compara id sem caixa", () => {
    expect(promotionAppliesToItem(selected, ITEM_A.toUpperCase())).toBe(true);
    expect(promotionAppliesToItem(selected, ITEM_B)).toBe(false);
  });
});
