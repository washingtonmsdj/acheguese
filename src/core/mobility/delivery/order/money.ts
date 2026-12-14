import { roundBrlAmount } from "@/shared/utils/currency";

/** Arredondamento de pedido: delega ao SSOT monetário compartilhado. */
export function roundMoney(value: number, fieldName = "value"): number {
  return roundBrlAmount(value, fieldName);
}
