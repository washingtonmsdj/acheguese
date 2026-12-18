import type {
  AdCampaignBillingStatus,
  AdCampaignReviewStatus,
  AdPlacementKey,
} from "@/core/business/promotions/types";

/**
 * Apresentação das campanhas na Central do gestor.
 *
 * As linhas vêm do banco com cast, sem validação de enum/data: valor fora
 * do contrato não pode virar badge vazio (rótulo inventado por omissão)
 * nem derrubar a página (`Intl.DateTimeFormat` lança `RangeError` em data
 * inválida). Desconhecido exibe o valor cru — como o status operacional
 * (onda 305A) — e ausência é declarada.
 */

const REVIEW_LABELS: Record<AdCampaignReviewStatus, string> = {
  draft: "Rascunho",
  pending: "Em revisao",
  approved: "Aprovado",
  rejected: "Rejeitado",
  archived: "Arquivado",
};

const BILLING_LABELS: Record<AdCampaignBillingStatus, string> = {
  unpaid: "Aguardando pagamento",
  authorized: "Autorizado",
  paid: "Pago",
  refunded: "Reembolsado",
  failed: "Falhou",
};

const PLACEMENT_LABELS: Record<AdPlacementKey, string> = {
  sidebar_widget: "Anuncios locais da Home",
  feed_sponsored: "Feed patrocinado",
  banner_top: "Banner superior",
  banner_bottom: "Banner inferior",
};

export const CAMPAIGN_PLACEMENT_OPTIONS = Object.entries(PLACEMENT_LABELS) as Array<
  [AdPlacementKey, string]
>;

function labelOrRaw(
  labels: Record<string, string>,
  value: string | null | undefined,
): string {
  const raw = value?.trim();
  if (!raw) return "Não informado";
  return labels[raw] ?? raw;
}

const STATUS_LABELS: Record<string, string> = {
  active: "Ativo",
  paused: "Pausado",
  ended: "Encerrado",
};

export function getCampaignStatusLabel(
  value: string | null | undefined,
): string {
  return labelOrRaw(STATUS_LABELS, value);
}

export function getCampaignReviewLabel(
  value: string | null | undefined,
): string {
  return labelOrRaw(REVIEW_LABELS, value);
}

export function getCampaignBillingLabel(
  value: string | null | undefined,
): string {
  return labelOrRaw(BILLING_LABELS, value);
}

export function getCampaignPlacementLabel(
  value: string | null | undefined,
): string {
  return labelOrRaw(PLACEMENT_LABELS, value);
}

export function formatCampaignDate(value: string | null | undefined): string {
  if (!value?.trim()) return "Sem data final";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data não reconhecida";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}
