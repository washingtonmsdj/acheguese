import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { brlAmountToCents, roundBrlAmount } from "@/shared/utils/currency";

/**
 * Dinheiro de cardápio (menu) fail-closed — onda 25 da lane de pagamentos.
 *
 * Antes: `MenuService` lia o preço do item com `Number(row.price ?? …)`
 * cru (NaN, negativo, string suja e >2 casas viravam preço exibido),
 * devolvia adicionais/variações com cast direto da linha e gravava
 * `base_price`/`price`/`price_adjustment` sem validar nada. As CHECKs
 * `>= 0` do banco não fecham a porta: `DECIMAL(10,2)` arredonda >2
 * casas em silêncio (o dinheiro muda sem ninguém ver) e o NaN do
 * Postgres numeric é maior que qualquer número, então passa por
 * `>= 0`. A variação nem CHECK tinha.
 *
 * Regra (mesma do SSOT `parseFareMoney`): preço válido é finito,
 * >= 0 e com no máximo 2 casas; inválido vira ausência na leitura
 * (nunca entra em exibição/soma como verdade) e recusa na escrita.
 * `price_adjustment` de variação é a exceção legítima de sinal: pode
 * ser negativo (desconto da variação, contrato da onda 7 de delivery),
 * mas precisa ser finito e ter no máximo 2 casas.
 */
export function parseMenuPrice(value: unknown): number | null {
  return parseFareMoney(value);
}

export function parsePriceAdjustment(value: unknown): number | null {
  let amount: number;
  if (typeof value === "number") {
    amount = value;
  } else if (
    typeof value === "string" &&
    /^-?(\d+\.\d{1,2}|\d+)$/.test(value.trim())
  ) {
    amount = Number(value.trim());
  } else {
    return null;
  }
  if (!Number.isFinite(amount)) return null;
  // >2 casas ou centavos inseguros: ausência, nunca arredondar calado.
  if (Math.abs(amount) > Number.MAX_SAFE_INTEGER / 100) return null;
  if (Math.abs(amount * 100 - brlAmountToCents(amount)) > 1e-6) return null;
  return roundBrlAmount(amount);
}

export function isValidMenuPrice(value: unknown): boolean {
  return parseMenuPrice(value) !== null;
}

export function isValidPriceAdjustment(value: unknown): boolean {
  return parsePriceAdjustment(value) !== null;
}
