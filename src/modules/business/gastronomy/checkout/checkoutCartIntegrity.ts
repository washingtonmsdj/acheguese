/**
 * checkoutCartIntegrity - integridade financeira do carrinho no
 * fechamento (onda 288A, residuo de pedidos/checkout).
 *
 * O carrinho gastronomy nao tem fonte de desconto/cupom: o total
 * legitimo e sempre subtotal + taxa de entrega, e o subtotal e a soma
 * das linhas (GastronomyCartService.recalculateCartTotals /
 * applyFulfillmentToCart). Sem esta trava, snapshot velho/adulterado
 * com total menor que subtotal + taxa era convertido pelo adapter em
 * `discount_total` inventado, e subtotal divergente da soma das linhas
 * so era barrado tarde, no SSOT de pedidos. Aqui o checkout bloqueia
 * antes de validar area/criar pedido, com erro honesto.
 *
 * A taxa de entrega tambem e conferida contra a taxa autoritativa da
 * area (check_delivery_eligibility): a superficie aplica esse valor
 * como override, mas o servico descartava o campo e aceitava qualquer
 * taxa vinda no carrinho (velha ou adulterada). Taxa ausente na
 * elegibilidade (null) nao e inventada nem bloqueia: vale a taxa do
 * carrinho, como hoje. A revalidacao autoritativa no servidor (preco,
 * taxa, desconto) segue bloqueio registrado, fora desta lane.
 */
import type { Cart } from "../types/menu";
import { formatBrl, money } from "../utils/currency";
import type { GastronomyFulfillmentMode } from "./checkoutRules";

const DIVERGENT_TOTALS_MESSAGE =
  "Os totais do carrinho divergem dos itens. Revise o carrinho e tente novamente.";

function provenMoney(value: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? money(value)
    : null;
}

export function assertCheckoutCartIntegrity(
  cart: Cart,
  fulfillmentMode: GastronomyFulfillmentMode,
): void {
  const subtotal = provenMoney(cart.subtotal);
  const deliveryFee = provenMoney(cart.delivery_fee);
  const total = provenMoney(cart.total);

  if (subtotal === null || deliveryFee === null || total === null) {
    throw new Error(DIVERGENT_TOTALS_MESSAGE);
  }

  let linesTotal = 0;
  for (const line of cart.items) {
    const lineSubtotal = provenMoney(line.subtotal);
    if (lineSubtotal === null) {
      throw new Error(DIVERGENT_TOTALS_MESSAGE);
    }
    linesTotal = money(linesTotal + lineSubtotal);
  }

  if (subtotal !== linesTotal) {
    throw new Error(DIVERGENT_TOTALS_MESSAGE);
  }

  if (fulfillmentMode !== "delivery" && deliveryFee !== 0) {
    throw new Error(
      "Pedidos de retirada ou consumo no local nao podem ter taxa de entrega. Revise o carrinho e tente novamente.",
    );
  }

  // Sem fonte de desconto no carrinho gastronomy, total menor que
  // subtotal + taxa nao e desconto: e divergencia. Total maior idem.
  if (total !== money(subtotal + deliveryFee)) {
    throw new Error(DIVERGENT_TOTALS_MESSAGE);
  }
}

export function assertCheckoutDeliveryFeeMatchesEligibility(
  cart: Cart,
  eligibilityDeliveryFee: number | null | undefined,
): void {
  if (eligibilityDeliveryFee === null || eligibilityDeliveryFee === undefined) {
    return;
  }

  const authoritativeFee = provenMoney(eligibilityDeliveryFee);
  if (authoritativeFee === null) {
    throw new Error(
      "Nao foi possivel confirmar a taxa de entrega da sua area. Tente novamente.",
    );
  }

  const cartFee = provenMoney(cart.delivery_fee);
  if (cartFee === null || cartFee !== authoritativeFee) {
    throw new Error(
      `A taxa de entrega mudou para ${formatBrl(authoritativeFee)}. ` +
        "Revise o total do pedido e confirme novamente.",
    );
  }
}
