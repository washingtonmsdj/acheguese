import { describe, expect, it } from "vitest";
import { assertCheckoutRecheck } from "./checkoutRecheck";
import type { Cart, MenuItemWithRelations } from "../types/menu";
import type { GastronomyBusiness } from "../types/gastronomy";

const business = {
  business_data_id: "business-1",
  name: "Pizzaria Teste",
} as unknown as GastronomyBusiness;

function cartWith(overrides: Partial<Cart["items"][number]> = {}): Cart {
  return {
    business_id: "business-1",
    fulfillment_mode: "takeout",
    items: [
      {
        item_id: "item-1",
        name: "Pizza",
        base_price: 50,
        quantity: 1,
        addons: [],
        subtotal: 50,
        ...overrides,
      },
    ],
    subtotal: 50,
    delivery_fee: 0,
    total: 50,
  };
}

function freshItem(
  overrides: Partial<MenuItemWithRelations> = {},
): MenuItemWithRelations {
  return {
    id: "item-1",
    category_id: "cat-1",
    name: "Pizza",
    base_price: 50,
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: false,
    display_order: 0,
    metadata: {},
    created_at: "2026-12-17T00:00:00Z",
    updated_at: "2026-12-17T00:00:00Z",
    variants: [],
    addons: [],
    ...overrides,
  };
}

function recheck(
  cart: Cart,
  fresh: MenuItemWithRelations | null,
  freshBusiness: GastronomyBusiness | null = business,
) {
  return () =>
    assertCheckoutRecheck({
      cart,
      freshBusiness,
      freshItemsById: new Map([["item-1", fresh]]),
    });
}

describe("assertCheckoutRecheck (onda 278)", () => {
  it("libera quando item fresco bate com o snapshot", () => {
    expect(recheck(cartWith(), freshItem())).not.toThrow();
  });

  it("bloqueia item que sumiu/pausou (fresco null) sem inventar motivo", () => {
    expect(recheck(cartWith(), null)).toThrow(
      /Não foi possível confirmar a disponibilidade de "Pizza"/,
    );
  });

  it("bloqueia item esgotado (estoque controlado em 0)", () => {
    expect(
      recheck(cartWith(), freshItem({ metadata: { stock_quantity: 0 } })),
    ).toThrow(/"Pizza" está esgotado/);
  });

  it("bloqueia estoque menor que a quantidade pedida e informa o restante", () => {
    expect(
      recheck(
        cartWith({ quantity: 3 }),
        freshItem({ metadata: { stock_quantity: 2 } }),
      ),
    ).toThrow(/Restam 2 unidade\(s\)/);
  });

  it("soma linhas do mesmo item contra o estoque", () => {
    const cart = cartWith({ quantity: 2 });
    cart.items.push({ ...cart.items[0], line_id: "line-2" });
    expect(
      recheck(cart, freshItem({ metadata: { stock_quantity: 3 } })),
    ).toThrow(/esgotado ou sem estoque suficiente/);
  });

  it("estoque nao provado (texto) e fail-closed", () => {
    expect(
      recheck(
        cartWith(),
        freshItem({
          metadata: { stock_quantity: "muitos" } as never,
        }),
      ),
    ).toThrow(/esgotado/);
  });

  it("sem controle de estoque nao bloqueia", () => {
    expect(
      recheck(cartWith({ quantity: 99 }), freshItem({ metadata: {} })),
    ).not.toThrow();
  });

  it("bloqueia preco divergente mostrando snapshot e preco fresco", () => {
    expect(recheck(cartWith(), freshItem({ base_price: 55 }))).toThrow(
      /preço de "Pizza" mudou de R\$\s?50,00 para R\$\s?55,00/,
    );
  });

  it("bloqueia variante removida e adicional com preco divergente", () => {
    const withVariant = cartWith({
      variant: { variant_id: "var-1", name: "Grande", price_adjustment: 10 },
    });
    expect(recheck(withVariant, freshItem())).toThrow(
      /opção "Grande" de "Pizza" não está mais disponível/,
    );

    const withAddon = cartWith({
      addons: [{ addon_id: "add-1", name: "Queijo", price: 5, quantity: 1 }],
    });
    expect(
      recheck(
        withAddon,
        freshItem({
          addons: [
            {
              id: "add-1",
              item_id: "item-1",
              name: "Queijo",
              price: 7,
              max_quantity: 3,
              is_available: true,
              display_order: 0,
              created_at: "2026-12-17T00:00:00Z",
              updated_at: "2026-12-17T00:00:00Z",
            },
          ],
        }),
      ),
    ).toThrow(/adicional "Queijo" de "Pizza" mudou/);
  });

  it("bloqueia negocio fresco ausente/inativo", () => {
    expect(recheck(cartWith(), freshItem(), null)).toThrow(
      /confirmar que o estabelecimento está ativo/,
    );
  });

  it("bloqueia horario provado fechado (mapa por dia)", () => {
    const closedBusiness = {
      ...business,
      horario_funcionamento: Object.fromEntries(
        [
          "sunday",
          "monday",
          "tuesday",
          "wednesday",
          "thursday",
          "friday",
          "saturday",
        ].map((day) => [day, { open: "00:00", close: "00:01" }]),
      ),
    } as unknown as GastronomyBusiness;
    // 00:00-00:01 so esta aberto no primeiro minuto do dia; fora dele
    // o status provado e fechado. Dentro dele, nao ha o que bloquear.
    const now = new Date();
    if (now.getHours() === 0 && now.getMinutes() === 0) return;
    expect(recheck(cartWith(), freshItem(), closedBusiness)).toThrow(
      /estabelecimento está fechado agora/,
    );
  });

  it("horario nao informado nao vira fechado inventado", () => {
    expect(recheck(cartWith(), freshItem(), business)).not.toThrow();
  });
});
