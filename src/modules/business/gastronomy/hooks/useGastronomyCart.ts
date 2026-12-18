import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";

import { useSessionContext } from "@/core/session";

import type { GastronomyBusiness } from "../types/gastronomy";
import type { Cart } from "../types/menu";
import { GastronomyCartService } from "../cart/GastronomyCartService";
import { useGastronomyCartStore } from "../cart/useGastronomyCartStore";
import {
  normalizeFulfillmentMode,
  resolveDefaultFulfillmentMode,
  resolveDeliveryFeeForFulfillment,
} from "../checkout/checkoutRules";

function buildEmptyBusinessCart(business: GastronomyBusiness): Cart {
  const fulfillmentMode = resolveDefaultFulfillmentMode(business);
  return GastronomyCartService.createEmptyCart(
    business.business_data_id,
    resolveDeliveryFeeForFulfillment(business, fulfillmentMode),
    fulfillmentMode,
  );
}

export function useGastronomyCart(business?: GastronomyBusiness | null) {
  const { activeProfile, isLoading, error } = useSessionContext();
  // useShallow evita re-renders quando o objeto retornado tem os mesmos valores
  const { cart, addItem, removeItem, clearCart, syncBusinessContext, bindOwner } = useGastronomyCartStore(
    useShallow((state) => ({
      cart: state.cart,
      addItem: state.addItem,
      removeItem: state.removeItem,
      clearCart: state.clearCart,
      syncBusinessContext: state.syncBusinessContext,
      bindOwner: state.bindOwner,
    })),
  );

  // Dono do carrinho persistido: troca de perfil/logout descarta o
  // carrinho do dono anterior. Sessao carregando ou com erro nao e
  // logout provado - nao descarta nada nesse estado.
  const activeProfileId = activeProfile?.id ?? null;
  useEffect(() => {
    if (isLoading || error) return;
    bindOwner(activeProfileId);
  }, [activeProfileId, bindOwner, error, isLoading]);

  const businessId = business?.business_data_id;
  const fulfillmentMode = business
    ? normalizeFulfillmentMode(business, cart?.fulfillment_mode)
    : "delivery";
  const deliveryFee = business
    ? resolveDeliveryFeeForFulfillment(business, fulfillmentMode)
    : 0;

  useEffect(() => {
    if (!businessId) return;

    syncBusinessContext({
      business_id: businessId,
      delivery_fee: deliveryFee,
      fulfillment_mode: fulfillmentMode,
    });
  }, [businessId, deliveryFee, fulfillmentMode, syncBusinessContext]);

  return useMemo(() => {
    if (!business) {
      return {
        cart: cart,
        hasCart: !!cart,
        isCurrentBusinessCart: false,
        itemCount: GastronomyCartService.getItemCount(cart),
        minimumOrderRemaining: 0,
        minimumOrderReached: true,
        addItem,
        removeItem,
        clearCart,
      };
    }

    const isCurrentBusinessCart = cart?.business_id === business.business_data_id;
    const currentCart = isCurrentBusinessCart ? cart : buildEmptyBusinessCart(business);
    const minimumOrderRemaining = GastronomyCartService.getMinimumOrderRemaining(
      currentCart,
      business.gastronomy_profile.minimum_order,
    );

    return {
      cart: currentCart,
      hasCart: isCurrentBusinessCart && currentCart.items.length > 0,
      isCurrentBusinessCart,
      itemCount: GastronomyCartService.getItemCount(currentCart),
      minimumOrderRemaining,
      minimumOrderReached: minimumOrderRemaining === 0,
      addItem,
      removeItem,
      clearCart,
    };
  }, [addItem, business, cart, clearCart, removeItem]);
}

