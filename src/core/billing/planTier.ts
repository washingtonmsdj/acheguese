/**
 * SSOT do mapeamento codigo de plano <-> PlanTier.
 *
 * Codigos canonicos: 'free' | 'pro' | 'delivery' (plan_code da assinatura)
 * e 'base-free' | 'base-pro' | 'base-delivery' (item_code do catalogo).
 * Qualquer outro valor e desconhecido: parse devolve null e
 * planTierFromPlanCode cai para FREE (fail-closed, nunca concede tier pago
 * por substring como 'professional' ou 'delivery-addon').
 * Nenhum consumidor deve reimplementar este mapeamento.
 */
import { PlanTier } from './types';

const BASE_PLAN_PREFIX = 'base-';

const PLAN_TIER_BY_CODE: Readonly<Record<string, PlanTier>> = {
  [PlanTier.FREE]: PlanTier.FREE,
  [PlanTier.PRO]: PlanTier.PRO,
  [PlanTier.DELIVERY]: PlanTier.DELIVERY,
};

/** Remove o prefixo de item do catalogo: 'base-pro' -> 'pro'. */
export function publicPlanCodeFromItemCode(itemCode: string): string {
  return itemCode.startsWith(BASE_PLAN_PREFIX)
    ? itemCode.slice(BASE_PLAN_PREFIX.length)
    : itemCode;
}

/** Tier exato do codigo, ou null quando o codigo nao e um plano conhecido. */
export function parsePlanTierCode(
  value: string | null | undefined,
): PlanTier | null {
  if (!value) return null;
  const normalized = publicPlanCodeFromItemCode(value.trim().toLowerCase());
  return PLAN_TIER_BY_CODE[normalized] ?? null;
}

/** Tier do codigo com fallback fail-closed para FREE. */
export function planTierFromPlanCode(
  value: string | null | undefined,
): PlanTier {
  return parsePlanTierCode(value) ?? PlanTier.FREE;
}

/**
 * item_code do catalogo para um codigo de plano: 'pro'/'base-pro' ->
 * 'base-pro'. Codigos que nao sao plano base voltam normalizados, sem
 * prefixo inventado (ex.: pacotes e addons).
 */
export function catalogItemCodeFromPlanCode(planCode: string): string {
  const tier = parsePlanTierCode(planCode);
  return tier ? `${BASE_PLAN_PREFIX}${tier}` : planCode.trim().toLowerCase();
}
