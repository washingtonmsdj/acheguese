import {
  isMenuItemOrderable,
  type Cart,
  type CartItem,
  type CartItemAddon,
  type CartItemVariant,
  type MenuCategory,
  type MenuItemAddon,
  type MenuItemVariant,
  type MenuItemWithRelations,
} from "../types/menu";
import type { GastronomyFulfillmentMode } from "../checkout/checkoutRules";
import { money } from "../utils/currency";
import {
  menuItemStockRejection,
} from "@/core/business/services/menuItemAvailability";

function provenPrice(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Preço inválido no cardápio (${label}).`);
  }
  return money(value);
}

/**
 * Onda 299A — fronteira de dinheiro do carrinho comum, fail-closed
 * (residuo da 291A, que fechou a pizza). Quantidade omitida vale 1;
 * quantidade explicita invalida recusa em vez de distorcer o total
 * (0/-2 viravam 1, 1.5 virava 1, Infinity gerava subtotal Infinity que
 * o recalculo zerava = item gratis). Adicional segue a mesma prova com
 * 0 legitimo (nao selecionado); o teto max_quantity continua clamp de
 * UX. Ajuste de variante negativo e desconto legitimo enquanto a
 * unidade nao ficar negativa — negativa recusa, nunca clamp para gratis
 * (a integridade do checkout aceita linha 0 como legitima).
 */
function provenQuantity(value: number | undefined, label: string): number {
  const quantity = value ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error(`Quantidade inválida no carrinho (${label}).`);
  }
  return quantity;
}

function provenAddonQuantity(value: number | undefined, label: string): number {
  const quantity = value ?? 0;
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error(`Quantidade inválida no carrinho (${label}).`);
  }
  return quantity;
}

function normalizeAddonSelection(
  addons: MenuItemAddon[],
  addonQuantities?: Record<string, number>,
): CartItemAddon[] {
  if (!addonQuantities) return [];

  // Seleção explícita (quantidade >= 1) de adicional desconhecido ou
  // indisponível nunca é ignorada em silêncio: o cliente pediu algo que não
  // entraria no pedido, então a adição falha (fail-closed) em vez de
  // confirmar sucesso com um item diferente do selecionado.
  const availableAddonIds = new Set(addons.map((addon) => addon.id));
  for (const [addonId, quantity] of Object.entries(addonQuantities)) {
    if (Math.floor(quantity) > 0 && !availableAddonIds.has(addonId)) {
      throw new Error(
        "Um adicional selecionado não está mais disponível. Revise o item e tente novamente.",
      );
    }
  }

  if (!addons.length) return [];

  return addons
    .map((addon) => {
      const quantity = Math.min(
        provenAddonQuantity(addonQuantities[addon.id], addon.name),
        addon.max_quantity || 1,
      );

      if (!quantity) return null;

      return {
        addon_id: addon.id,
        name: addon.name,
        price: provenPrice(addon.price, addon.name),
        quantity,
      } satisfies CartItemAddon;
    })
    .filter((addon): addon is CartItemAddon => addon !== null);
}

function resolveVariant(
  variants: MenuItemVariant[],
  variantId?: string | null,
): CartItemVariant | undefined {
  // Seleção explícita de variante inexistente/indisponível nunca cai para a
  // default/primeira (outro nome e preço): falha fail-closed. Sem seleção
  // (null/undefined/vazio), o default legítimo continua valendo.
  let selectedVariant: MenuItemVariant | undefined;
  if (variantId) {
    selectedVariant = variants.find((variant) => variant.id === variantId);
    if (!selectedVariant) {
      throw new Error(
        "A variação selecionada não está mais disponível. Selecione outra opção.",
      );
    }
  } else {
    if (!variants.length) return undefined;
    selectedVariant =
      variants.find((variant) => variant.is_default) || variants[0];
  }

  if (!selectedVariant) return undefined;

  return {
    variant_id: selectedVariant.id,
    name: selectedVariant.name,
    price_adjustment: Number.isFinite(selectedVariant.price_adjustment) ? money(selectedVariant.price_adjustment) : (() => { throw new Error("Preço inválido no cardápio (variante)."); })(),
  };
}

function calculateLineSubtotal(params: {
  base_price: number;
  quantity: number;
  variant?: CartItemVariant;
  addons: CartItemAddon[];
}): number {
  const unitPrice = money(provenPrice(params.base_price, "item") + (params.variant?.price_adjustment ?? 0));
  if (unitPrice < 0) {
    throw new Error("Preço inválido no cardápio (variante).");
  }
  const addonsTotal = money(
    params.addons.reduce(
      (total, addon) => total + addon.price * addon.quantity,
      0,
    ),
  );

  return money(unitPrice * params.quantity + addonsTotal);
}

/**
 * Linha pre-montada (ex.: pizza estruturada via addCartItem) nao passa por
 * buildCartItem: sem prova aqui, subtotal NaN/negativo era zerado no
 * recalculo (item gratis silencioso) e subtotal divergente da formula
 * (base+variante)*qtd+adicionais so explodia no adapter do checkout.
 * Dinheiro fail-closed na fronteira do carrinho: nao prova, nao entra.
 */
function assertProvenCartItem(item: CartItem): void {
  const fail = () => {
    throw new Error("Item do carrinho com preco invalido. Revise o item e tente novamente.");
  };
  if (!item || typeof item !== "object") fail();
  if (!item.item_id?.trim() || !item.name?.trim()) fail();
  if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000) fail();
  const basePrice = provenPrice(item.base_price, item.name);
  const adjustment = item.variant?.price_adjustment ?? 0;
  if (!Number.isFinite(adjustment)) fail();
  const unitPrice = money(basePrice + adjustment);
  if (unitPrice < 0) fail();
  if (!Array.isArray(item.addons)) fail();
  let addonsTotal = 0;
  for (const addon of item.addons) {
    if (!addon?.addon_id?.trim() || !addon.name?.trim()) fail();
    if (!Number.isInteger(addon.quantity) || addon.quantity < 1 || addon.quantity > 1000) fail();
    addonsTotal = money(addonsTotal + provenPrice(addon.price, addon.name) * addon.quantity);
  }
  if (!Number.isFinite(item.subtotal) || item.subtotal < 0) fail();
  if (money(item.subtotal) !== money(unitPrice * item.quantity + addonsTotal)) fail();
}

export interface BuildCartItemInput {
  item: MenuItemWithRelations;
  /** Categoria provada quando o item nao a carrega (ex.: quick-add). */
  category?: Pick<MenuCategory, "id" | "is_available"> | null;
  quantity?: number;
  variant_id?: string | null;
  addon_quantities?: Record<string, number>;
  special_instructions?: string;
}

export class GastronomyCartService {
  private static normalizeDeliveryFee(
    deliveryFee: number,
    fulfillmentMode: GastronomyFulfillmentMode = "delivery",
  ): number {
    return fulfillmentMode === "delivery" && Number.isFinite(deliveryFee) && deliveryFee >= 0 ? money(deliveryFee) : 0;
  }

  static createEmptyCart(
    businessId: string,
    deliveryFee = 0,
    fulfillmentMode: GastronomyFulfillmentMode = "delivery",
  ): Cart {
    const normalizedDeliveryFee = this.normalizeDeliveryFee(deliveryFee, fulfillmentMode);
    return {
      business_id: businessId,
      fulfillment_mode: fulfillmentMode,
      items: [],
      subtotal: 0,
      delivery_fee: normalizedDeliveryFee,
      total: normalizedDeliveryFee,
    };
  }

  static buildCartItem(input: BuildCartItemInput): CartItem {
    const { item } = input;

    const quantity = provenQuantity(input.quantity, item.name);
    const stockRejection = menuItemStockRejection(item, quantity);
    if (stockRejection) {
      throw new Error(stockRejection);
    }
    // Fail-closed: item inativo, de categoria inativa ou de categoria
    // desconhecida (sem categoria provada) nao entra no carrinho.
    const category = input.category ?? item.category;
    if (
      !isMenuItemOrderable(item, category) ||
      (category && category.id !== item.category_id)
    ) {
      throw new Error("Não é possível adicionar um item indisponível ao carrinho.");
    }
    const availableVariants = (item.variants ?? []).filter(
      (variant) => variant.is_available,
    );
    const availableAddons = (item.addons ?? []).filter((addon) => addon.is_available);
    const variant = resolveVariant(availableVariants, input.variant_id);
    const addons = normalizeAddonSelection(availableAddons, input.addon_quantities);
    const specialInstructions = input.special_instructions?.trim() || undefined;
    const subtotal = calculateLineSubtotal({
      base_price: item.base_price,
      quantity,
      variant,
      addons,
    });
    const lineId = crypto.randomUUID();

    return {
      line_id: lineId,
      item_id: item.id,
      category_id: item.category_id,
      name: item.name,
      image_url: item.image_url,
      base_price: provenPrice(item.base_price, item.name),
      quantity,
      variant,
      addons,
      special_instructions: specialInstructions,
      subtotal,
    };
  }

  static recalculateCartTotals(cart: Cart): Cart {
    const subtotal = money(
      cart.items.reduce((total, item) => total + (Number.isFinite(item.subtotal) ? Math.max(0, item.subtotal) : 0), 0),
    );
    const deliveryFee = Number.isFinite(cart.delivery_fee) && cart.delivery_fee >= 0 ? money(cart.delivery_fee) : 0;

    return {
      ...cart,
      subtotal,
      delivery_fee: deliveryFee,
      total: money(subtotal + deliveryFee),
    };
  }

  static appendItem(
    cart: Cart | null,
    params: {
      business_id: string;
      delivery_fee: number;
      fulfillment_mode?: GastronomyFulfillmentMode;
      cart_item: CartItem;
    },
  ): Cart {
    assertProvenCartItem(params.cart_item);
    const fulfillmentMode = params.fulfillment_mode ?? cart?.fulfillment_mode ?? "delivery";
    // Taxa de entrega suja (NaN/negativa/infinita) nao vira entrega gratis:
    // normalizeDeliveryFee zerava em silencio. Retirada/local ignoram a taxa.
    if (
      fulfillmentMode === "delivery" &&
      (!Number.isFinite(params.delivery_fee) || params.delivery_fee < 0)
    ) {
      throw new Error("Taxa de entrega invalida. Atualize a pagina e tente novamente.");
    }
    const baseCart =
      cart && cart.business_id === params.business_id
        ? {
            ...cart,
            fulfillment_mode: fulfillmentMode,
            delivery_fee: this.normalizeDeliveryFee(params.delivery_fee, fulfillmentMode),
          }
        : this.createEmptyCart(params.business_id, params.delivery_fee, fulfillmentMode);

    return this.recalculateCartTotals({
      ...baseCart,
      items: [...baseCart.items, params.cart_item],
    });
  }

  static removeItem(cart: Cart | null, lineId: string): Cart | null {
    if (!cart) return null;

    const nextItems = cart.items.filter((item) => item.line_id !== lineId);
    if (!nextItems.length) return null;

    return this.recalculateCartTotals({
      ...cart,
      items: nextItems,
    });
  }

  static syncDeliveryFee(
    cart: Cart | null,
    deliveryFee: number,
    fulfillmentMode?: GastronomyFulfillmentMode,
  ): Cart | null {
    if (!cart) return null;

    const nextFulfillmentMode = fulfillmentMode ?? cart.fulfillment_mode ?? "delivery";
    return this.recalculateCartTotals({
      ...cart,
      fulfillment_mode: nextFulfillmentMode,
      delivery_fee: this.normalizeDeliveryFee(deliveryFee, nextFulfillmentMode),
    });
  }

  static getItemCount(cart: Cart | null): number {
    if (!cart) return 0;

    return cart.items.reduce((total, item) => total + item.quantity, 0);
  }

  static getMinimumOrderRemaining(
    cart: Cart | null,
    minimumOrder?: number | null,
  ): number {
    if (!minimumOrder) return 0;

    const subtotal = cart?.subtotal ?? 0;
    return Math.max(0, money(minimumOrder) - subtotal);
  }

  static isMinimumOrderReached(
    cart: Cart | null,
    minimumOrder?: number | null,
  ): boolean {
    return this.getMinimumOrderRemaining(cart, minimumOrder) === 0;
  }
}
