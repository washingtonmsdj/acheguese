import type { Cart } from "../types/menu";
import { money } from "../utils/currency";

/**
 * Onda 292A — taxa de entrega da area no checkout em folha (Sheet).
 *
 * A superficie em pagina resolve a elegibilidade da area e aplica a
 * taxa autoritativa (check_delivery_eligibility) como override antes
 * da revisao; a folha (checkout premium) nunca consultava a area e
 * cobrava a taxa generica do perfil da loja. Com taxa de bairro
 * diferente, o cliente pagava taxa errada — e, com a conferencia de
 * integridade do servico, o pedido era recusado no submit sem a folha
 * ter como corrigir o total exibido.
 *
 * Juiz puro da reconciliacao, sem inventar dinheiro:
 * - taxa ausente na elegibilidade (null/undefined): nao inventa nem
 *   bloqueia; vale a taxa ja exibida no carrinho;
 * - taxa presente mas invalida (negativa/nao-finita): fail-closed
 *   (null), nunca vira gratis nem desconto;
 * - taxa igual a exibida: carrinho segue como esta;
 * - taxa diferente: devolve carrinho corrigido marcado como alterado,
 *   para a tela mostrar o novo total e exigir nova confirmacao —
 *   nunca cobrar valor diferente do que o cliente viu.
 */
export interface EligibilityFeeResolution {
  cart: Cart;
  feeChanged: boolean;
}

export function resolveEligibilityDeliveryFee(
  cart: Cart,
  eligibilityDeliveryFee: number | null | undefined,
): EligibilityFeeResolution | null {
  if (eligibilityDeliveryFee === null || eligibilityDeliveryFee === undefined) {
    return { cart, feeChanged: false };
  }

  if (!Number.isFinite(eligibilityDeliveryFee) || eligibilityDeliveryFee < 0) {
    return null;
  }

  const authoritativeFee = money(eligibilityDeliveryFee);
  if (authoritativeFee === money(cart.delivery_fee)) {
    return { cart, feeChanged: false };
  }

  return {
    cart: {
      ...cart,
      delivery_fee: authoritativeFee,
      total: money(cart.subtotal + authoritativeFee),
    },
    feeChanged: true,
  };
}
