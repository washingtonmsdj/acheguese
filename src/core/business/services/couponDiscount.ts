import { parseFareMoney } from "@/core/mobility/services/fareMoney";

/**
 * Cupom fail-closed — SSOT unico de leitura/escrita (pagamentos onda 24).
 *
 * Antes: a tabela `coupons` guarda o desconto como TEXTO livre
 * (`desconto`) com o significado dado por `tipo` ("porcentagem",
 * "valor" ou "brinde"), e ninguem validava nada: o admin gravava e
 * exibia qualquer string ("abc", "150%" de desconto, "-20" de valor),
 * `usos`/`max_usos` negativos ou fracionarios passavam crus pras
 * estatisticas (uso negativo SUBTRAIA do total) e a pagina publica
 * inventava limite de 100 usos quando `max_usos` era NULL (NULL =
 * sem limite no contrato da tabela).
 *
 * Regra: desconto de tipo numerico (porcentagem/valor) so e valido
 * se parseia como dinheiro/percentual valido (> 0; percentual <=
 * 100); invalido vira ausencia/recusa, nunca valor cru exibido,
 * somado ou gravado. Tipo "brinde" (ou ausente/desconhecido) trata o
 * desconto como texto livre de exibicao — so exige texto nao vazio,
 * porque e o comportamento de exibicao existente e nao ha numero
 * para validar. Contagem (usos/max_usos) so e valida como inteiro
 * >= 0; NULL em max_usos = sem limite, nunca um numero inventado.
 */

export const COUPON_TYPES = ["porcentagem", "valor", "brinde"] as const;
export type CouponType = (typeof COUPON_TYPES)[number];

export function normalizeCouponType(
  tipo: string | null | undefined,
): CouponType | null {
  if (typeof tipo !== "string") return null;
  const normalized = tipo.trim().toLowerCase();
  return (COUPON_TYPES as readonly string[]).includes(normalized)
    ? (normalized as CouponType)
    : null;
}

function parseCouponNumeric(raw: string): number | null {
  // Aceita o formato de exibicao ("10", "10%", "R$ 20", "20,50"):
  // tira o simbolo do tipo e normaliza a virgula decimal antes de
  // delegar ao SSOT de dinheiro (que exige >= 0 e <= 2 casas).
  const cleaned = raw
    .trim()
    .replace(/%\s*$/, "")
    .replace(/^R\$\s*/i, "")
    .trim()
    .replace(",", ".");
  return parseFareMoney(cleaned);
}

/**
 * Valor numerico do desconto quando o tipo e numerico
 * (porcentagem/valor). Retorna null quando o tipo nao e numerico
 * (brinde/ausente) OU quando o texto nao parseia — quem precisa
 * distinguir usa isCouponDiscountValid.
 */
export function parseCouponDiscountValue(
  desconto: string | null | undefined,
  tipo: string | null | undefined,
): number | null {
  const type = normalizeCouponType(tipo);
  if (type !== "porcentagem" && type !== "valor") return null;
  if (typeof desconto !== "string") return null;
  const value = parseCouponNumeric(desconto);
  if (value === null || value <= 0) return null;
  if (type === "porcentagem" && value > 100) return null;
  return value;
}

export function isCouponDiscountValid(
  desconto: string | null | undefined,
  tipo: string | null | undefined,
): boolean {
  if (typeof desconto !== "string" || desconto.trim().length === 0) {
    return false;
  }
  const type = normalizeCouponType(tipo);
  if (type === "porcentagem" || type === "valor") {
    return parseCouponDiscountValue(desconto, tipo) !== null;
  }
  return true;
}

/** Contagem valida: inteiro >= 0. Invalido (negativo, fracionario, NaN, texto) vira null. */
export function sanitizeCouponCount(
  value: number | null | undefined,
): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0
    ? value
    : null;
}

export function isInvalidCouponCount(
  value: number | null | undefined,
): boolean {
  return value !== null && value !== undefined && sanitizeCouponCount(value) === null;
}

/** Linha de cupom com qualquer campo numerico presente-mas-invalido. */
export function hasInvalidCouponData(row: {
  desconto?: string | null;
  tipo?: string | null;
  usos?: number | null;
  max_usos?: number | null;
}): boolean {
  if (
    row.desconto !== null &&
    row.desconto !== undefined &&
    !isCouponDiscountValid(row.desconto, row.tipo)
  ) {
    return true;
  }
  return isInvalidCouponCount(row.usos) || isInvalidCouponCount(row.max_usos);
}

export interface CouponAvailability {
  /** Usos restantes; null = sem limite (max_usos NULL), nunca inventado. */
  remaining: number | null;
  /** Percentual usado 0-100; null = sem limite, sem barra de progresso. */
  percentUsed: number | null;
  exhausted: boolean;
}

export function resolveCouponAvailability(
  usos: number | null | undefined,
  maxUsos: number | null | undefined,
): CouponAvailability {
  const used = sanitizeCouponCount(usos) ?? 0;
  const max = sanitizeCouponCount(maxUsos);
  if (max === null) {
    return { remaining: null, percentUsed: null, exhausted: false };
  }
  if (max === 0) {
    return { remaining: 0, percentUsed: 100, exhausted: true };
  }
  return {
    remaining: Math.max(0, max - used),
    percentUsed: Math.min(100, (used / max) * 100),
    exhausted: used >= max,
  };
}
