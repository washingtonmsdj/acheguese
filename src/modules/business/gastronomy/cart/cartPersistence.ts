/**
 * cartPersistence - juiz puro do carrinho persistido (onda 285A).
 *
 * Defeito na base: o store persistia `{ cart }` sem dono, sem TTL, sem
 * versao e sem validacao na reidratacao. Num aparelho compartilhado o
 * carrinho (com observacoes do cliente) sobrevivia a logout/troca de
 * perfil por tempo indeterminado, com snapshot de preco velho; e um
 * localStorage corrompido/adulterado (preco negativo, quantidade
 * absurda, total que nao fecha) voltava verbatim para o checkout.
 *
 * Regras (SSOT, sem legado - projeto em dev):
 * - Envelope versionado com dono (perfil) e `saved_at`; formato antigo
 *   sem dono/TTL e descartado na migracao, nunca "aproveitado".
 * - TTL de 24h desde a ultima mutacao do carrinho (adicionar/remover);
 *   sincronizar taxa de entrega nao renova o prazo.
 * - Reidratacao valida forma e consistencia de totais; qualquer desvio
 *   descarta o carrinho inteiro (fail-closed), nunca corrige em silencio.
 * - Troca de perfil descarta carrinho de outro dono; logout descarta
 *   carrinho com dono. Carrinho de visitante (sem dono) e reivindicado
 *   pelo primeiro perfil que logar - nao ha identidade para conferir.
 *
 * O recheck de preco/disponibilidade contra dados frescos e da onda 278
 * (checkoutRecheck); a validacao autoritativa no servidor (preco,
 * estoque, idempotencia) segue bloqueio registrado, fora desta lane.
 */
import type { Cart } from "../types/menu";

export const GASTRONOMY_CART_TTL_MS = 24 * 60 * 60 * 1000;
export const GASTRONOMY_CART_PERSIST_VERSION = 1;

export interface PersistedGastronomyCart {
  cart: Cart | null;
  cart_owner_profile_id: string | null;
  cart_saved_at: number | null;
}

export const EMPTY_PERSISTED_CART: PersistedGastronomyCart = {
  cart: null,
  cart_owner_profile_id: null,
  cart_saved_at: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isQuantity(value: unknown, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= max
  );
}

function isValidCartItem(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (!isNonEmptyString(value.item_id) || !isNonEmptyString(value.name)) {
    return false;
  }
  if (!isMoney(value.base_price) || !isMoney(value.subtotal)) return false;
  if (!isQuantity(value.quantity, 999)) return false;
  if (value.line_id !== undefined && !isNonEmptyString(value.line_id)) {
    return false;
  }
  if (
    value.special_instructions !== undefined &&
    typeof value.special_instructions !== "string"
  ) {
    return false;
  }
  if (value.variant !== undefined && value.variant !== null) {
    const variant = value.variant;
    if (!isRecord(variant)) return false;
    if (!isNonEmptyString(variant.variant_id)) return false;
    if (
      typeof variant.price_adjustment !== "number" ||
      !Number.isFinite(variant.price_adjustment)
    ) {
      return false;
    }
  }
  if (!Array.isArray(value.addons)) return false;
  return value.addons.every(
    (addon) =>
      isRecord(addon) &&
      isNonEmptyString(addon.addon_id) &&
      isMoney(addon.price) &&
      isQuantity(addon.quantity, 999),
  );
}

export function isValidPersistedCart(value: unknown): value is Cart {
  if (!isRecord(value)) return false;
  if (!isNonEmptyString(value.business_id)) return false;
  if (!Array.isArray(value.items) || value.items.length === 0) return false;
  if (!value.items.every(isValidCartItem)) return false;
  if (!isMoney(value.subtotal) || !isMoney(value.delivery_fee)) return false;
  if (!isMoney(value.total)) return false;

  const items = value.items as Cart["items"];
  const linesTotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  // Totais sao derivados (recalculateCartTotals): divergencia alem de
  // arredondamento de centavo = snapshot corrompido/adulterado.
  if (Math.abs(linesTotal - value.subtotal) > 0.01) return false;
  if (Math.abs(value.subtotal + value.delivery_fee - value.total) > 0.01) {
    return false;
  }
  return true;
}

export function isCartExpired(
  savedAt: number | null,
  now: number = Date.now(),
): boolean {
  if (savedAt === null || !Number.isFinite(savedAt)) return true;
  // Relogio adulterado/para tras nao estende a vida do snapshot.
  if (savedAt > now) return true;
  return now - savedAt > GASTRONOMY_CART_TTL_MS;
}

/**
 * Decide o que sobrevive a reidratacao. Qualquer duvida = vazio.
 */
export function resolvePersistedCart(
  persisted: unknown,
  now: number = Date.now(),
): PersistedGastronomyCart {
  if (!isRecord(persisted)) return EMPTY_PERSISTED_CART;
  const { cart, cart_owner_profile_id, cart_saved_at } = persisted;
  if (cart === null || cart === undefined) return EMPTY_PERSISTED_CART;
  if (
    cart_owner_profile_id !== null &&
    !isNonEmptyString(cart_owner_profile_id)
  ) {
    return EMPTY_PERSISTED_CART;
  }
  if (typeof cart_saved_at !== "number" || isCartExpired(cart_saved_at, now)) {
    return EMPTY_PERSISTED_CART;
  }
  if (!isValidPersistedCart(cart)) return EMPTY_PERSISTED_CART;
  return {
    cart,
    cart_owner_profile_id: cart_owner_profile_id as string | null,
    cart_saved_at,
  };
}

/**
 * Aplica a identidade atual ao carrinho em memoria/persistido.
 * Retorna o envelope resultante (pode descartar o carrinho).
 */
export function bindCartOwner(
  current: PersistedGastronomyCart,
  profileId: string | null,
): PersistedGastronomyCart {
  if (!current.cart) {
    return { ...EMPTY_PERSISTED_CART, cart_owner_profile_id: profileId };
  }
  if (profileId === null) {
    // Logout: carrinho com dono nao fica para o proximo usuario do
    // aparelho. Carrinho de visitante (sem dono) permanece.
    return current.cart_owner_profile_id === null
      ? current
      : EMPTY_PERSISTED_CART;
  }
  if (
    current.cart_owner_profile_id !== null &&
    current.cart_owner_profile_id !== profileId
  ) {
    return { ...EMPTY_PERSISTED_CART, cart_owner_profile_id: profileId };
  }
  return { ...current, cart_owner_profile_id: profileId };
}
