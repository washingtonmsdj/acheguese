export const CLASSIFIED_STATUS = {
  ACTIVE: "active",
  INACTIVE: "inactive",
  SOLD: "sold",
  PENDING: "pending",
  REJECTED: "rejected",
} as const;

export type ClassifiedStatusValue =
  (typeof CLASSIFIED_STATUS)[keyof typeof CLASSIFIED_STATUS];

export const CLASSIFIED_STATUS_VALUES = Object.values(CLASSIFIED_STATUS);

/**
 * Status que o dono pode definir/transicionar (onda 293B): pending e
 * rejected são decisão da moderação — o dono não pode se autoaprovar
 * reativando/pausando/vendendo um anúncio em análise ou rejeitado, nem
 * pela tela de edição nem pelo painel do detalhe. SSOT único: write-model,
 * mutations e UI leem daqui.
 */
export const CLASSIFIED_OWNER_STATUSES = [
  CLASSIFIED_STATUS.ACTIVE,
  CLASSIFIED_STATUS.INACTIVE,
  CLASSIFIED_STATUS.SOLD,
] as const;

export type ClassifiedOwnerStatus = (typeof CLASSIFIED_OWNER_STATUSES)[number];

export function isClassifiedOwnerStatus(
  value: unknown,
): value is ClassifiedOwnerStatus {
  return CLASSIFIED_OWNER_STATUSES.includes(value as ClassifiedOwnerStatus);
}
