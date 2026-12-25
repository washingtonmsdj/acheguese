/**
 * GastronomyCheckoutService - SSOT de checkout de gastronomia.
 *
 * Fluxo:
 * Cart -> recheck fresco (disponibilidade/estoque/preco/horario) ->
 * GastronomyOrderOriginAdapter -> OrderDeliverySSOTService.createOrder -> orders.
 */

import { logger } from "@/shared/utils/logger";
import {
  getMenuItem,
  getMenusByBusiness,
  getMenuWithCategories,
} from "@/core/business/services/menu.queries";
import { orderableMenuItemIds, type Cart } from "../types/menu";
import type { GastronomyBusiness } from "../types/gastronomy";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";
import { GastronomyOrderOriginAdapter } from "@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter";
import type { OrderRecord } from "@/core/mobility/delivery/order/types";
import { DeliveryAreaService } from "@/core/business/services/GastronomyDeliveryAreaService";
import { cartStockRecheckRejection } from "@/core/business/services/menuItemAvailability";
import {
  assertCheckoutCartBelongsToBusiness,
  isPlatformCourierUnavailableForCheckout,
  assertCheckoutFulfillmentMode,
  requiresDeliveryDestination,
  resolveAcceptedPaymentMethods,
  type GastronomyCheckoutPaymentMethod,
  type GastronomyFulfillmentMode,
} from "../checkout/checkoutRules";
import { assertCheckoutRecheck } from "../checkout/checkoutRecheck";
import { getGastronomyBusiness } from "@/core/business/services/gastronomy.queries";
import {
  assertCheckoutCartIntegrity,
  assertCheckoutDeliveryFeeMatchesEligibility,
} from "../checkout/checkoutCartIntegrity";
import { assertCheckoutMinimumOrder } from "../checkout/minimumOrder";

export interface CreateGastronomyCheckoutOrderInput {
  customer_profile_id: string;
  actor_profile_id: string;
  business: GastronomyBusiness;
  cart: Cart;
  fulfillment_mode?: GastronomyFulfillmentMode;
  payment_method?: string;
  notes?: string;
  customer_snapshot?: {
    full_name?: string | null;
    phone?: string | null;
    email?: string | null;
  };
  delivery_snapshot?: {
    address_id?: string | null;
    lat?: number | null;
    lng?: number | null;
    recipient_name?: string | null;
    phone?: string | null;
    postal_code?: string | null;
    street?: string | null;
    number?: string | null;
    complement?: string | null;
    reference?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    state?: string | null;
  };
}

/**
 * Recheck de pedibilidade com o menu fresco: carrinho persistido pode
 * conter item cuja categoria (ou o proprio item) foi desativada
 * depois de entrar no carrinho. Item fora do conjunto pedivel
 * (categoria inativa/desconhecida ou item inativo) barra o pedido
 * nomeando o item; sem menu provado, nada e pedivel (fail-closed).
 */
async function assertCartItemsStillOrderable(
  businessDataId: string,
  cart: Cart,
): Promise<void> {
  const menus = await getMenusByBusiness(businessDataId);
  const menusWithCategories = await Promise.all(
    menus.map((menu) => getMenuWithCategories(menu.id)),
  );
  const orderableIds = orderableMenuItemIds(menusWithCategories);
  const blocked = cart.items.filter((item) => !orderableIds.has(item.item_id));
  if (blocked.length > 0) {
    throw new Error(
      `Item indisponível no cardápio atual: ${blocked
        .map((item) => item.name)
        .join(", ")}. Remova do carrinho para continuar.`,
    );
  }
}

export class GastronomyCheckoutService {
  static async createOrder(
    input: CreateGastronomyCheckoutOrderInput,
  ): Promise<OrderRecord> {
    try {
      // Antes de qualquer validacao de area/pagamento: carrinho de
      // outra loja nunca vira pedido desta (onda 289A).
      assertCheckoutCartBelongsToBusiness(input.cart, input.business);

      const fulfillmentMode = assertCheckoutFulfillmentMode(
        input.business,
        input.fulfillment_mode ?? input.cart.fulfillment_mode,
      );

      if (!input.cart.items.length) {
        throw new Error("O carrinho precisa ter pelo menos um item.");
      }

      const normalizedPaymentMethod = input.payment_method?.trim().toLowerCase();
      if (!normalizedPaymentMethod) {
        // Pedido sem forma combinada nao e pedido valido: nao inventar
        // pix nem registrar pagamento indefinido para a loja descobrir depois.
        throw new Error("Selecione uma forma de pagamento aceita pelo estabelecimento para concluir o pedido.");
      }
      const paymentMethod =
        normalizedPaymentMethod as GastronomyCheckoutPaymentMethod;
      const acceptedPaymentMethods = resolveAcceptedPaymentMethods(input.business);
      if (!acceptedPaymentMethods.has(paymentMethod)) {
        throw new Error(
          "Forma de pagamento indisponivel para este estabelecimento.",
        );
      }

      assertCheckoutMinimumOrder(
        input.business.gastronomy_profile.minimum_order,
        input.cart.subtotal,
      );

      // Totais divergentes (incl. desconto sem fonte) nao chegam a
      // validar area nem a virar pedido (onda 288A).
      assertCheckoutCartIntegrity(input.cart, fulfillmentMode);

      // Recheck fail-closed: rele cada item na hora do pedido. Item
      // que esgotou/pausou depois de entrar no carrinho (ou cuja
      // leitura falhou) bloqueia o checkout com mensagem honesta;
      // nunca cria pedido de item sem estoque provado.
      const freshEntries = await Promise.all(
        [...new Set(input.cart.items.map((item) => item.item_id))].map(
          async (itemId) => [itemId, await getMenuItem(itemId)] as const,
        ),
      );
      const stockRejection = cartStockRecheckRejection(
        input.cart.items,
        new Map(freshEntries),
      );
      if (stockRejection) {
        throw new Error(stockRejection);
      }

      if (isPlatformCourierUnavailableForCheckout(input.business, fulfillmentMode)) {
        throw new Error(
          "Entrega por rede de motoboy ainda nao esta disponivel neste lancamento. Ajuste a loja para frota propria ou use retirada/no local.",
        );
      }

      await assertCartItemsStillOrderable(
        input.business.business_data_id,
        input.cart,
      );

      if (requiresDeliveryDestination(fulfillmentMode)) {
        const postalCode = input.delivery_snapshot?.postal_code?.trim();
        const street = input.delivery_snapshot?.street?.trim();
        const number = input.delivery_snapshot?.number?.trim();
        const neighborhood = input.delivery_snapshot?.neighborhood?.trim();
        const city = input.delivery_snapshot?.city?.trim();
        const state = input.delivery_snapshot?.state?.trim();

        if (!postalCode || !street || !number || !neighborhood || !city || !state) {
          throw new Error(
            "Destino de entrega incompleto. Informe CEP, rua, numero, bairro, cidade e estado para validar a area.",
          );
        }

        const eligibilityResult = await DeliveryAreaService.checkEligibility(
          input.business.business_data_id,
          neighborhood,
          city,
          state,
          input.cart.total,
        );

        if (eligibilityResult.error || !eligibilityResult.data) {
          throw new Error(
            eligibilityResult.error ||
              "Nao foi possivel validar sua area de entrega no momento.",
          );
        }

        if (!eligibilityResult.data.is_eligible) {
          throw new Error(
            eligibilityResult.data.message ||
              "Este endereco esta fora da area de entrega deste estabelecimento.",
          );
        }

        // A taxa autoritativa e a da area; taxa velha/adulterada no
        // carrinho nao fecha pedido (onda 288A).
        assertCheckoutDeliveryFeeMatchesEligibility(
          input.cart,
          eligibilityResult.data.delivery_fee,
        );
      }

      // Recheck cliente pre-envio (onda 278): o carrinho e snapshot;
      // revalidar disponibilidade/estoque/preco/horario com dados
      // frescos do read model existente e bloquear divergencia com
      // mensagem honesta, sem cobrar preco novo silenciosamente.
      // O recheck autoritativo no servidor segue como bloqueio
      // registrado (sem migration/Edge nesta lane).
      const uniqueItemIds = [
        ...new Set(input.cart.items.map((item) => item.item_id)),
      ];
      const [freshBusiness, freshItems] = await Promise.all([
        getGastronomyBusiness(input.business.business_data_id),
        Promise.all(uniqueItemIds.map((itemId) => getMenuItem(itemId))),
      ]);
      assertCheckoutRecheck({
        cart: input.cart,
        freshBusiness,
        freshItemsById: new Map(
          uniqueItemIds.map((itemId, index) => [
            itemId,
            freshItems[index] ?? null,
          ]),
        ),
      });

      const createOrderInput = GastronomyOrderOriginAdapter.toCreateOrderInput({
        customer_profile_id: input.customer_profile_id,
        actor_profile_id: input.actor_profile_id,
        business: input.business,
        cart: input.cart,
        fulfillment_mode: fulfillmentMode,
        payment_method: paymentMethod,
        notes: input.notes,
        customer_snapshot: input.customer_snapshot,
        delivery_snapshot: input.delivery_snapshot,
      });

      const result = await OrderDeliverySSOTService.createOrder(createOrderInput);

      if (!result.success || !result.data) {
        throw new Error(result.error || "Falha ao criar pedido.");
      }

      logger.info("[GastronomyCheckoutService] Pedido criado com sucesso via SSOT", {
        order_id: result.data.id,
        customer_profile_id: input.customer_profile_id,
        business_id: input.business.business_data_id,
      });

      return result.data;
    } catch (error) {
      logger.error("[GastronomyCheckoutService] Erro ao criar pedido", error as Error, {
        customer_profile_id: input.customer_profile_id,
        business_data_id: input.business.business_data_id,
      });
      throw error;
    }
  }
}
