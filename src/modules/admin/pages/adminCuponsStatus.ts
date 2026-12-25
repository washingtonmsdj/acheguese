import { resolveCouponEligibility } from "@/core/business/services/couponDiscount";
import type { CouponData } from "@/core/admin";

// Status exibido no painel vem da elegibilidade SSOT
// (couponDiscount), nao so da flag is_active: cupom vencido,
// esgotado ou com desconto/contagem invalidos aparecia como
// "Ativo" verde mesmo inelegivel para qualquer uso.
export type AdminCouponStatusTone = "active" | "inactive" | "blocked";

export interface AdminCouponStatus {
  label: string;
  tone: AdminCouponStatusTone;
}

export function resolveAdminCouponStatus(
  coupon: CouponData,
  now: Date = new Date(),
): AdminCouponStatus {
  const eligibility = resolveCouponEligibility(
    {
      is_active: coupon.is_active,
      codigo: coupon.codigo,
      validade: coupon.validade,
      desconto: coupon.desconto,
      tipo: coupon.tipo ?? coupon.tipo_desconto,
      usos: coupon.usos,
      max_usos: coupon.max_usos,
    },
    now,
  );

  if (eligibility.eligible) {
    // A leitura saneia contagens invalidas; a linha suja nao pode
    // voltar a parecer saudavel so porque o numero foi saneado.
    return coupon.invalid_data
      ? { label: "Inválido", tone: "blocked" }
      : { label: "Ativo", tone: "active" };
  }

  switch (eligibility.reason) {
    case "inactive":
      return { label: "Inativo", tone: "inactive" };
    case "expired":
      return { label: "Vencido", tone: "blocked" };
    case "exhausted":
      return { label: "Esgotado", tone: "blocked" };
    default:
      return { label: "Inválido", tone: "blocked" };
  }
}

// validade NULL = sem vencimento declarado; texto ilegivel e
// "Validade inválida", nunca "Invalid Date" nem "-". Data somente
// (YYYY-MM-DD) e exibida no proprio dia, sem deslocar pelo fuso.
export function formatCouponValidade(
  validade: string | null | undefined,
): string {
  if (validade === null || validade === undefined) return "Sem validade";
  const trimmed = validade.trim();
  if (trimmed.length === 0) return "Validade inválida";

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      parsed.getUTCFullYear() !== Number(year) ||
      parsed.getUTCMonth() !== Number(month) - 1 ||
      parsed.getUTCDate() !== Number(day)
    ) {
      return "Validade inválida";
    }
    return `${day}/${month}/${year}`;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "Validade inválida";
  return parsed.toLocaleDateString("pt-BR");
}
