import type { PricingRule } from "@/core/pricing/types";

export interface PricingRuleFormState {
  mode: PricingRule["mode"];
  name: string;
  baseFare: string;
  pricePerKm: string;
  pricePerMinute: string;
  minimumFare: string;
  maximumFare: string;
  isActive: boolean;
}

/**
 * Estado inicial do diálogo a cada abertura (onda 323A): a instância de
 * criação fica montada na página, então sem reset ela reabria com os
 * valores da regra anterior (risco de duplicar regra ativa). Editar parte
 * da regra; criar parte sempre em branco.
 */
export function initialPricingRuleForm(
  rule?: PricingRule,
): PricingRuleFormState {
  return {
    mode: rule?.mode ?? "ride",
    name: rule?.name ?? "",
    baseFare: rule ? String(rule.baseFare) : "",
    pricePerKm: rule ? String(rule.pricePerKm) : "",
    pricePerMinute: rule ? String(rule.pricePerMinute) : "",
    minimumFare: rule ? String(rule.minimumFare) : "",
    maximumFare:
      rule?.maximumFare === undefined || rule?.maximumFare === null
        ? ""
        : String(rule.maximumFare),
    isActive: rule?.isActive ?? true,
  };
}

export type PricingRulePayload = Omit<PricingRule, "id">;

/**
 * Payload de escrita. Campo "Valor Máximo" vazio é `null` explícito —
 * nunca `undefined`: no update, `undefined` significa "não mexer", então
 * limpar o teto mantinha o valor antigo no banco enquanto o toast dizia
 * "atualizada com sucesso" (sucesso falso). Nome só com espaços é
 * inválido (o `required` do input aceita). Retorna `null` se inválido.
 */
export function buildPricingRulePayload(
  form: PricingRuleFormState,
  rule?: PricingRule,
): PricingRulePayload | null {
  const name = form.name.trim();
  if (!name) return null;
  return {
    mode: form.mode,
    name,
    baseFare: parseFloat(form.baseFare),
    pricePerKm: parseFloat(form.pricePerKm),
    pricePerMinute: parseFloat(form.pricePerMinute),
    minimumFare: parseFloat(form.minimumFare),
    maximumFare: form.maximumFare.trim()
      ? parseFloat(form.maximumFare)
      : null,
    isActive: form.isActive,
    metadata: rule?.metadata ?? { commercial_status: "provisional" },
  };
}
