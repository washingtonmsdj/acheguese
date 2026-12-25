import { isValidMoney } from "@/core/mobility/delivery/order/sourceMetadata";
import { formatBrl, money } from "../utils/currency";

/**
 * Pedido minimo da loja no SSOT de checkout (onda 301A).
 *
 * Antes o minimo so existia como botao desabilitado na UI
 * (useGastronomyCart/StickyOrderBar/Sheet/Surface): qualquer chamada
 * fora do botao criava pedido abaixo do minimo configurado, e um
 * minimum_order corrompido (NaN/negativo/>2 casas) sumia em silencio
 * no `if (!minimumOrder)` do helper do carrinho.
 *
 * Contrato:
 * - ausente/null/0 = loja sem minimo (legitimo, nao bloqueia);
 * - minimo presente precisa ser dinheiro provado; corrompido e
 *   fail-closed, nunca "sem minimo" fingido;
 * - a base e o subtotal dos itens (mesma base da UI), a taxa de
 *   entrega nao conta para atingir o minimo.
 */
export function assertCheckoutMinimumOrder(
  minimumOrder: number | null | undefined,
  cartSubtotal: number,
): void {
  if (minimumOrder === null || minimumOrder === undefined) return;

  if (!isValidMoney(minimumOrder)) {
    throw new Error(
      "Pedido mínimo da loja está configurado com valor inválido. Tente novamente mais tarde ou fale com o estabelecimento.",
    );
  }

  if (minimumOrder === 0) return;

  if (!isValidMoney(cartSubtotal) || cartSubtotal < minimumOrder) {
    const remaining = isValidMoney(cartSubtotal)
      ? money(minimumOrder - cartSubtotal)
      : minimumOrder;
    throw new Error(
      `Pedido abaixo do pedido mínimo de ${formatBrl(minimumOrder)}. Faltam ${formatBrl(remaining)} em itens para concluir.`,
    );
  }
}
