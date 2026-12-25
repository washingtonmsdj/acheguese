import { beforeEach, describe, expect, it, vi } from "vitest";

const callRPC = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
  callRPC: (...args: unknown[]) => callRPC(...args),
}));

vi.mock("@/core/contact", () => ({
  EntityContactService: {
    getVisibleForEntity: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock("@/core/business/services/menu.queries", () => ({
  getMenuItem: vi.fn(),
  getMenusByBusiness: vi.fn(),
  getMenuWithCategories: vi.fn(),
}));
vi.mock("@/core/business/services/gastronomy.queries", () => ({
  getGastronomyBusiness: vi.fn(),
}));

vi.mock("@/core/business/services/GastronomyDeliveryAreaService", () => ({
  DeliveryAreaService: { checkEligibility: vi.fn() },
}));

vi.mock("@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter", () => ({
  GastronomyOrderOriginAdapter: { toCreateOrderInput: vi.fn() },
}));

vi.mock("@/core/mobility/delivery/services/OrderDeliverySSOTService", () => ({
  OrderDeliverySSOTService: { createOrder: vi.fn() },
}));

import { PublicSnapshotRpcService } from "@/core/business/services/PublicSnapshotRpcService";
import {
  getMenusByBusiness,
  getMenuWithCategories,
} from "@/core/business/services/menu.queries";
import { GastronomyOrderOriginAdapter } from "@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";
import { GastronomyCartService } from "../cart/GastronomyCartService";
import { GastronomyCheckoutService } from "../services/GastronomyCheckoutService";
import {
  isMenuItemOrderable,
  orderableMenuCategories,
  orderableMenuItemIds,
  type MenuCategory,
  type MenuItemWithRelations,
  type MenuWithCategories,
} from "../types/menu";

const activeCategory: MenuCategory = {
  id: "cat-ativa",
  menu_id: "menu-1",
  name: "Pratos",
  display_order: 1,
  is_available: true,
  created_at: "",
  updated_at: "",
};

function makeItem(
  overrides: Partial<MenuItemWithRelations> = {},
): MenuItemWithRelations {
  return {
    id: "item-1",
    category_id: "cat-ativa",
    name: "Moqueca",
    base_price: 42,
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: false,
    display_order: 1,
    metadata: {},
    created_at: "",
    updated_at: "",
    category: activeCategory,
    ...overrides,
  };
}

describe("categoria inativa/desconhecida nao e pedivel (onda 280)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("SSOT: menu so expoe categoria ativa e ids pediveis coerentes", () => {
    const menu = {
      id: "menu-1",
      categories: [
        { ...activeCategory, items: [makeItem()] },
        {
          ...activeCategory,
          id: "cat-inativa",
          is_available: false,
          items: [makeItem({ id: "item-2", category_id: "cat-inativa" })],
        },
        {
          ...activeCategory,
          id: "cat-outra",
          items: [
            makeItem({ id: "item-3", category_id: "cat-desconhecida" }),
            makeItem({ id: "item-4", category_id: "cat-outra", is_available: false }),
          ],
        },
      ],
    } as unknown as MenuWithCategories;

    expect(orderableMenuCategories(menu).map((c) => c.id)).toEqual([
      "cat-ativa",
      "cat-outra",
    ]);
    expect([...orderableMenuItemIds([menu])]).toEqual(["item-1"]);
    expect(isMenuItemOrderable(makeItem())).toBe(true);
    expect(
      isMenuItemOrderable(makeItem({ category: { ...activeCategory, is_available: false } })),
    ).toBe(false);
    expect(isMenuItemOrderable(makeItem({ category: undefined }))).toBe(false);
  });

  it("carrinho: ativa entra com category_id; inativa/desconhecida/divergente barra", () => {
    const cartItem = GastronomyCartService.buildCartItem({ item: makeItem() });
    expect(cartItem.category_id).toBe("cat-ativa");

    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeItem({ category: { ...activeCategory, is_available: false } }),
      }),
    ).toThrow("item indisponível");
    expect(() =>
      GastronomyCartService.buildCartItem({ item: makeItem({ category: undefined }) }),
    ).toThrow("item indisponível");
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeItem({ category: undefined }),
        category: { id: "cat-ativa", is_available: false },
      }),
    ).toThrow("item indisponível");
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeItem({ category: undefined }),
        category: { id: "outra-categoria", is_available: true },
      }),
    ).toThrow("item indisponível");
  });

  it("snapshot: categoria inativa/desconhecida/conflitante nao atravessa; is_active provado atravessa", async () => {
    const item = (id: string, categoryId: string) => ({
      id,
      category_id: categoryId,
      name: id,
      base_price: 10,
      is_available: true,
    });
    callRPC.mockResolvedValue({
      data: {
        identity: {
          profileId: "profile-1",
          businessId: "business-1",
          slug: "loja",
          canonicalBusinessUrl: "/ba/salvador/pituba/empresas/loja",
        },
        institutional: {
          name: "Loja",
          business: { id: "b-1", profile_id: "profile-1", business_data_id: "business-1" },
        },
        seo: { canonical: "/ba/salvador/pituba/empresas/loja" },
        gastronomy: {
          profile: { id: "gastro-1" },
          business: { id: "b-1", profile_id: "profile-1", business_data_id: "business-1" },
          menu: {
            id: "menu-1",
            business_id: "business-1",
            name: "Cardapio",
            categories: [
              {
                id: "cat-ativa",
                name: "Pratos",
                is_available: true,
                items: [item("item-1", "cat-ativa"), item("item-x", "cat-alheia")],
              },
              { id: "cat-inativa", name: "Oculta", is_available: false, items: [item("item-2", "cat-inativa")] },
              { id: "cat-sem-flag", name: "Sem flag", items: [item("item-3", "cat-sem-flag")] },
              { id: "cat-is-active", name: "Admin", is_active: true, items: [item("item-4", "cat-is-active")] },
              {
                id: "cat-conflito",
                name: "Conflito",
                is_available: true,
                is_active: false,
                items: [item("item-5", "cat-conflito")],
              },
            ],
          },
          promotions: [],
          commerce: { businessDataId: "business-1" },
        },
      },
      error: null,
    });

    const snapshot = await PublicSnapshotRpcService.getGastronomySnapshotBySlug({
      state: "ba",
      city: "salvador",
      territorySlug: "pituba",
      slug: "loja",
    });

    const categories = snapshot?.gastronomy.menu?.categories ?? [];
    expect(categories.map((c) => c.id)).toEqual(["cat-ativa", "cat-is-active"]);
    expect(categories[0]?.items.map((i) => i.id)).toEqual(["item-1"]);
    expect(categories[0]?.items[0]?.category?.id).toBe("cat-ativa");
    expect(categories[0]?.items[0]?.category?.is_available).toBe(true);
  });

  it("checkout recheck: categoria desativada depois do carrinho barra nomeando o item", async () => {
    vi.mocked(getMenusByBusiness).mockResolvedValue([{ id: "menu-1" }] as never);
    // Query direta ja filtra categoria inativa: menu fresco sem a categoria.
    vi.mocked(getMenuWithCategories).mockResolvedValue({
      id: "menu-1",
      categories: [],
    } as never);

    await expect(
      GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: {
          business_data_id: "business-1",
          gastronomy_profile: { takeout_enabled: true },
        } as never,
        cart: {
          business_id: "business-1",
          fulfillment_mode: "takeout",
          items: [
            {
              item_id: "item-1",
              category_id: "cat-inativa",
              name: "Moqueca",
              base_price: 42,
              quantity: 1,
              addons: [],
              subtotal: 42,
            },
          ],
          subtotal: 42,
          delivery_fee: 0,
          total: 42,
        } as never,
        payment_method: "pix",
        fulfillment_mode: "takeout",
      }),
    ).rejects.toThrow(/não está mais disponível/);
    expect(GastronomyOrderOriginAdapter.toCreateOrderInput).not.toHaveBeenCalled();
    expect(OrderDeliverySSOTService.createOrder).not.toHaveBeenCalled();
  });
});
