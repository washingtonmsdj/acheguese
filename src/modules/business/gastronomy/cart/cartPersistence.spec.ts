import { describe, expect, it } from "vitest";

import type { Cart } from "../types/menu";
import {
  bindCartOwner,
  EMPTY_PERSISTED_CART,
  GASTRONOMY_CART_TTL_MS,
  isCartExpired,
  resolvePersistedCart,
} from "./cartPersistence";

const NOW = 1_800_000_000_000;

function validCart(overrides: Partial<Cart> = {}): Cart {
  return {
    business_id: "business-1",
    fulfillment_mode: "takeout",
    items: [
      {
        line_id: "line-1",
        item_id: "item-1",
        name: "Pizza",
        base_price: 50,
        quantity: 2,
        addons: [{ addon_id: "add-1", name: "Queijo", price: 5, quantity: 1 }],
        special_instructions: "sem cebola",
        subtotal: 105,
      },
    ],
    subtotal: 105,
    delivery_fee: 0,
    total: 105,
    ...overrides,
  };
}

function envelope(overrides: Record<string, unknown> = {}) {
  return {
    cart: validCart(),
    cart_owner_profile_id: "profile-1",
    cart_saved_at: NOW - 60_000,
    ...overrides,
  };
}

describe("resolvePersistedCart (onda 285A)", () => {
  it("mantem carrinho valido, com dono e dentro do TTL", () => {
    const resolved = resolvePersistedCart(envelope(), NOW);
    expect(resolved.cart?.business_id).toBe("business-1");
    expect(resolved.cart_owner_profile_id).toBe("profile-1");
  });

  it("descarta formato antigo sem dono/TTL (sem legado)", () => {
    expect(resolvePersistedCart({ cart: validCart() }, NOW)).toEqual(
      EMPTY_PERSISTED_CART,
    );
  });

  it("descarta carrinho vencido e saved_at no futuro", () => {
    expect(
      resolvePersistedCart(
        envelope({ cart_saved_at: NOW - GASTRONOMY_CART_TTL_MS - 1 }),
        NOW,
      ),
    ).toEqual(EMPTY_PERSISTED_CART);
    expect(
      resolvePersistedCart(envelope({ cart_saved_at: NOW + 60_000 }), NOW),
    ).toEqual(EMPTY_PERSISTED_CART);
    expect(isCartExpired(null, NOW)).toBe(true);
  });

  it("descarta snapshot corrompido/adulterado sem corrigir em silencio", () => {
    const cases: unknown[] = [
      envelope({ cart: validCart({ total: 1 }) }),
      envelope({ cart: validCart({ subtotal: 1, total: 1 }) }),
      envelope({
        cart: validCart({
          items: [{ ...validCart().items[0], base_price: -50 }],
        }),
      }),
      envelope({
        cart: validCart({
          items: [{ ...validCart().items[0], quantity: 100_000 }],
        }),
      }),
      envelope({
        cart: validCart({
          items: [{ ...validCart().items[0], quantity: 1.5 }],
        }),
      }),
      envelope({ cart: validCart({ items: [] , subtotal: 0, total: 0 }) }),
      envelope({ cart_owner_profile_id: 42 }),
      "lixo",
      null,
    ];
    for (const persisted of cases) {
      expect(resolvePersistedCart(persisted, NOW)).toEqual(EMPTY_PERSISTED_CART);
    }
  });
});

describe("bindCartOwner (onda 285A)", () => {
  const owned = {
    cart: validCart(),
    cart_owner_profile_id: "profile-1",
    cart_saved_at: NOW,
  };

  it("mesmo perfil mantem; visitante reivindica ao logar", () => {
    expect(bindCartOwner(owned, "profile-1").cart).not.toBeNull();
    const guest = { ...owned, cart_owner_profile_id: null };
    const claimed = bindCartOwner(guest, "profile-2");
    expect(claimed.cart).not.toBeNull();
    expect(claimed.cart_owner_profile_id).toBe("profile-2");
  });

  it("troca de perfil descarta carrinho do dono anterior", () => {
    const bound = bindCartOwner(owned, "profile-2");
    expect(bound.cart).toBeNull();
    expect(bound.cart_owner_profile_id).toBe("profile-2");
  });

  it("logout descarta carrinho com dono e mantem o de visitante", () => {
    expect(bindCartOwner(owned, null)).toEqual(EMPTY_PERSISTED_CART);
    const guest = { ...owned, cart_owner_profile_id: null };
    expect(bindCartOwner(guest, null).cart).not.toBeNull();
  });
});
