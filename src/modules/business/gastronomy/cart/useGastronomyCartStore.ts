import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { Cart, CartItem } from "../types/menu";
import type { GastronomyFulfillmentMode } from "../checkout/checkoutRules";
import {
  GastronomyCartService,
  type BuildCartItemInput,
} from "./GastronomyCartService";
import {
  bindCartOwner,
  EMPTY_PERSISTED_CART,
  GASTRONOMY_CART_PERSIST_VERSION,
  resolvePersistedCart,
  type PersistedGastronomyCart,
} from "./cartPersistence";

interface GastronomyCartStoreState extends PersistedGastronomyCart {
  addItem: (input: {
    business_id: string;
    delivery_fee: number;
    fulfillment_mode?: GastronomyFulfillmentMode;
    item_input: BuildCartItemInput;
  }) => Cart;
  addCartItem: (input: {
    business_id: string;
    delivery_fee: number;
    fulfillment_mode?: GastronomyFulfillmentMode;
    cart_item: CartItem;
  }) => Cart;
  removeItem: (lineId: string) => void;
  clearCart: () => void;
  syncBusinessContext: (input: {
    business_id: string;
    delivery_fee: number;
    fulfillment_mode?: GastronomyFulfillmentMode;
  }) => void;
  bindOwner: (profileId: string | null) => void;
}

export const useGastronomyCartStore = create<GastronomyCartStoreState>()(
  persist(
    (set) => ({
      ...EMPTY_PERSISTED_CART,

      addItem: ({ business_id, delivery_fee, fulfillment_mode, item_input }) => {
        const cartItem = GastronomyCartService.buildCartItem(item_input);

        let nextCart: Cart | null = null;
        set((state) => {
          nextCart = GastronomyCartService.appendItem(state.cart, {
            business_id,
            delivery_fee,
            fulfillment_mode,
            cart_item: cartItem,
          });

          return {
            cart: nextCart,
            cart_saved_at: Date.now(),
          };
        });

        return nextCart as Cart;
      },

      addCartItem: ({ business_id, delivery_fee, fulfillment_mode, cart_item }) => {
        let nextCart: Cart | null = null;
        set((state) => {
          nextCart = GastronomyCartService.appendItem(state.cart, {
            business_id,
            delivery_fee,
            fulfillment_mode,
            cart_item,
          });

          return {
            cart: nextCart,
            cart_saved_at: Date.now(),
          };
        });

        return nextCart as Cart;
      },

      removeItem: (lineId) =>
        set((state) => {
          const cart = GastronomyCartService.removeItem(state.cart, lineId);
          return cart
            ? { cart, cart_saved_at: Date.now() }
            : { ...EMPTY_PERSISTED_CART, cart_owner_profile_id: state.cart_owner_profile_id };
        }),

      clearCart: () =>
        set((state) => ({
          ...EMPTY_PERSISTED_CART,
          cart_owner_profile_id: state.cart_owner_profile_id,
        })),

      syncBusinessContext: ({ business_id, delivery_fee, fulfillment_mode }) =>
        set((state) => {
          if (!state.cart) return state;
          if (state.cart.business_id !== business_id) return state;

          // Sincronizar contexto nao renova o TTL do snapshot.
          return {
            cart: GastronomyCartService.syncDeliveryFee(
              state.cart,
              delivery_fee,
              fulfillment_mode,
            ),
          };
        }),

      bindOwner: (profileId) =>
        set((state) => bindCartOwner(state, profileId)),
    }),
    {
      name: "gastronomy-cart-store",
      version: GASTRONOMY_CART_PERSIST_VERSION,
      partialize: (state) => ({
        cart: state.cart,
        cart_owner_profile_id: state.cart_owner_profile_id,
        cart_saved_at: state.cart_saved_at,
      }),
      // Formato antigo (sem dono/TTL) e descartado: sem legado.
      migrate: () => EMPTY_PERSISTED_CART,
      merge: (persisted, current) => ({
        ...current,
        ...resolvePersistedCart(persisted),
      }),
    },
  ),
);
