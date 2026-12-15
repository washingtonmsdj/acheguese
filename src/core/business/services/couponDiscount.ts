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

/**
 * Contrato explicito de elegibilidade/aplicacao (gastronomia,
 * cupom/desconto fail-closed). Antes a leitura publica so filtrava
 * `is_active` na lista — e nem isso no detalhe: cupom expirado,
 * esgotado, inativo ou com desconto invalido era exibido como
 * disponivel e o codigo podia ser copiado. Elegibilidade e uma
 * decisao unica, com motivo, reutilizavel pela lista, pelo detalhe
 * e por qualquer aplicacao futura no carrinho: inelegivel nunca
 * gera desconto, nunca total negativo e nunca promessa na tela.
 * `validade` NULL = sem expiracao declarada; data somente
 * (YYYY-MM-DD) vale ate o fim daquele dia (UTC); validade presente
 * mas ilegivel reprova (nunca vira "sem validade").
 */
export type CouponIneligibilityReason =
  | "inactive"
  | "missing-code"
  | "invalid-validade"
  | "expired"
  | "invalid-count"
  | "exhausted"
  | "invalid-discount";

export interface CouponEligibilityInput {
  is_active?: boolean | null;
  codigo?: string | null;
  validade?: string | null;
  desconto?: string | null;
  tipo?: string | null;
  usos?: number | null;
  max_usos?: number | null;
}

export type CouponEligibility =
  | { eligible: true; reason: "ok" }
  | { eligible: false; reason: CouponIneligibilityReason };

function couponExpiryTime(validade: string): number | null {
  const trimmed = validade.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const start = Date.parse(`${trimmed}T00:00:00.000Z`);
    return Number.isNaN(start) ? null : start + 86_400_000;
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

export function resolveCouponEligibility(
  row: CouponEligibilityInput,
  now: Date = new Date(),
): CouponEligibility {
  if (row.is_active !== true) return { eligible: false, reason: "inactive" };
  if (typeof row.codigo !== "string" || row.codigo.trim().length === 0) {
    return { eligible: false, reason: "missing-code" };
  }
  if (row.validade !== null && row.validade !== undefined) {
    if (typeof row.validade !== "string" || row.validade.trim().length === 0) {
      return { eligible: false, reason: "invalid-validade" };
    }
    const expiry = couponExpiryTime(row.validade);
    if (expiry === null) return { eligible: false, reason: "invalid-validade" };
    if (expiry <= now.getTime()) return { eligible: false, reason: "expired" };
  }
  if (isInvalidCouponCount(row.usos) || isInvalidCouponCount(row.max_usos)) {
    return { eligible: false, reason: "invalid-count" };
  }
  if (resolveCouponAvailability(row.usos, row.max_usos).exhausted) {
    return { eligible: false, reason: "exhausted" };
  }
  if (!isCouponDiscountValid(row.desconto, row.tipo)) {
    return { eligible: false, reason: "invalid-discount" };
  }
  return { eligible: true, reason: "ok" };
}

export interface CouponApplication {
  eligible: boolean;
  reason: "ok" | CouponIneligibilityReason | "invalid-subtotal";
  /** Desconto monetario em reais (2 casas); 0 para brinde/inelegivel. */
  discountAmount: number;
  /** Subtotal apos desconto; nunca negativo, nunca acima do subtotal. */
  total: number;
}

/**
 * Aplica o cupom a um subtotal em centavos inteiros: porcentagem
 * arredonda para o centavo mais proximo, valor fixo e limitado ao
 * subtotal e "brinde" nao tem efeito monetario (beneficio e o item,
 * nao um numero inventado). Subtotal invalido reprova sem desconto.
 */
export function applyCouponDiscount(
  subtotal: number,
  row: CouponEligibilityInput,
  now: Date = new Date(),
): CouponApplication {
  if (
    typeof subtotal !== "number" ||
    !Number.isFinite(subtotal) ||
    subtotal < 0 ||
    Math.abs(subtotal * 100 - Math.round(subtotal * 100)) > 1e-9
  ) {
    return { eligible: false, reason: "invalid-subtotal", discountAmount: 0, total: 0 };
  }
  const subtotalCents = Math.round(subtotal * 100);
  const eligibility = resolveCouponEligibility(row, now);
  if (!eligibility.eligible) {
    return {
      eligible: false,
      reason: eligibility.reason,
      discountAmount: 0,
      total: subtotalCents / 100,
    };
  }
  const type = normalizeCouponType(row.tipo);
  const value = parseCouponDiscountValue(row.desconto, row.tipo);
  let discountCents = 0;
  if (type === "porcentagem" && value !== null) {
    discountCents = Math.round((subtotalCents * value) / 100);
  } else if (type === "valor" && value !== null) {
    discountCents = Math.min(subtotalCents, Math.round(value * 100));
  }
  discountCents = Math.min(subtotalCents, Math.max(0, discountCents));
  return {
    eligible: true,
    reason: "ok",
    discountAmount: discountCents / 100,
    total: (subtotalCents - discountCents) / 100,
  };
}

/**
 * Desconto de promocao de cardapio (`menu_promotions`) fail-closed:
 * a consulta ja filtra janela/ativo, mas `discount_value` chegava
 * cru (percentual 150, valor negativo, NaN). Tipo desconhecido ou
 * valor fora do dominio reprova a promocao inteira na leitura
 * publica — nunca exibir promessa que nao pode ser honrada.
 * `buy_x_get_y`: valor e a quantidade minima inteira (>= 2, leve
 * pelo menos 1 a mais); sem regra estruturada, nao inventamos Y.
 */
export function isMenuPromotionDiscountValid(
  discountType: string | null | undefined,
  discountValue: number | null | undefined,
): boolean {
  if (typeof discountValue !== "number" || !Number.isFinite(discountValue)) {
    return false;
  }
  switch (discountType) {
    case "percentage":
      return discountValue > 0 && discountValue <= 100 &&
        Math.abs(discountValue * 100 - Math.round(discountValue * 100)) <= 1e-9;
    case "fixed_amount":
      return discountValue > 0 &&
        Math.abs(discountValue * 100 - Math.round(discountValue * 100)) <= 1e-9;
    case "buy_x_get_y":
      return Number.isInteger(discountValue) && discountValue >= 2;
    default:
      return false;
  }
}
