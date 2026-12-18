import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { resolveSafeRedirectUrl } from "@/shared/utils/safeRedirect";

export const BUSINESS_PROFILE_CORRECTION_FIELDS = [
  { id: "name", label: "Nome", autoApply: true },
  { id: "address", label: "Endereco", autoApply: false },
  { id: "map_location", label: "Localizacao no mapa", autoApply: false },
  { id: "phone", label: "Telefone", autoApply: false },
  { id: "whatsapp", label: "WhatsApp", autoApply: false },
  { id: "website", label: "Site", autoApply: true },
  { id: "opening_hours", label: "Horario de funcionamento", autoApply: false },
  { id: "category", label: "Categoria", autoApply: true },
  { id: "school_type", label: "Tipo de escola", autoApply: true },
  { id: "school_network", label: "Rede escolar", autoApply: true },
  { id: "inep_code", label: "Codigo INEP", autoApply: true },
  { id: "education_levels", label: "Etapas de ensino", autoApply: true },
  { id: "shifts", label: "Turnos", autoApply: true },
  { id: "enrollment_status", label: "Situacao de matricula", autoApply: true },
  { id: "infrastructure", label: "Infraestrutura", autoApply: false },
  { id: "operating_status", label: "Situacao de funcionamento", autoApply: false },
  { id: "other", label: "Outro dado factual", autoApply: false },
] as const;

export type BusinessProfileCorrectionField =
  (typeof BUSINESS_PROFILE_CORRECTION_FIELDS)[number]["id"];

export type BusinessProfileCorrectionStatus =
  | "pending"
  | "under_review"
  | "applied"
  | "rejected";

export interface BusinessProfileCorrectionRecord {
  id: string;
  business_id: string;
  reporter_profile_id?: string;
  field_code: BusinessProfileCorrectionField;
  proposed_value: string;
  source_url: string | null;
  explanation: string | null;
  status: BusinessProfileCorrectionStatus;
  created_at: string;
}

export interface BusinessProfileCorrectionQueueItem {
  id: string;
  business_id: string;
  profile_id: string;
  business_name: string;
  field_code: BusinessProfileCorrectionField;
  proposed_value: string;
  source_url: string | null;
  explanation: string | null;
  status: BusinessProfileCorrectionStatus;
  created_at: string;
}

/**
 * Paginacao da fila de qualidade de dados (admin ondas 7-8). A RPC
 * list_business_profile_correction_queue limitava a resposta a 50
 * linhas e nao devolvia total (migration 20260906091527); a onda 7
 * expôs o teto e a pagina avisava o truncamento. A onda 8 amplia a RPC
 * (migration 20261212540000) com p_offset e total_count exato do
 * filtro: 50 segue sendo o tamanho maximo de pagina, e o total real
 * vem do banco -- nenhum total e derivado do tamanho da pagina.
 */
export const BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT = 50;
export const BUSINESS_PROFILE_CORRECTION_QUEUE_MAX_OFFSET = 10000;

export interface BusinessProfileCorrectionQueuePage {
  items: BusinessProfileCorrectionQueueItem[];
  total: number;
  limit: number;
  offset: number;
  totalPages: number;
}

export function normalizeBusinessProfileCorrectionQueuePagination(
  limit: number = BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
  offset = 0,
): { limit: number; offset: number } {
  const safeLimit = Number.isFinite(limit)
    ? Math.min(
        Math.max(Math.floor(limit), 1),
        BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
      )
    : BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT;
  const safeOffset = Number.isFinite(offset)
    ? Math.min(
        Math.max(Math.floor(offset), 0),
        BUSINESS_PROFILE_CORRECTION_QUEUE_MAX_OFFSET,
      )
    : 0;
  return { limit: safeLimit, offset: safeOffset };
}

interface BusinessProfileCorrectionQueueRpcRow
  extends Omit<BusinessProfileCorrectionQueueItem, "id"> {
  id: string | null;
  total_count?: number | string | null;
}

function sanitizeQueueTotal(
  rawTotal: number | string | null | undefined,
  fallback: number,
): number {
  const parsed = typeof rawTotal === "string" ? Number(rawTotal) : rawTotal;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0
    ? Math.floor(parsed)
    : fallback;
}

function correctionErrorMessage(message: string): string {
  if (message.includes("managed_profile_should_be_edited_directly")) {
    return "Quem administra este perfil deve corrigir o dado diretamente pela Central.";
  }
  if (message.includes("rate_limit")) {
    return "Limite de sugestoes atingido. Tente novamente mais tarde.";
  }
  if (message.includes("active_profile_required")) {
    return "Selecione um perfil ativo antes de sugerir a correcao.";
  }
  if (message.includes("requires_manual_application")) {
    return "Este campo exige revisao manual antes de ser aplicado.";
  }
  if (message.includes("not_authorized")) {
    return "Voce nao tem permissao para esta acao.";
  }
  return "Nao foi possivel concluir a correcao de dados.";
}

// Limites da tela de sugestao; o service e o SSOT da validacao para
// qualquer chamador nao gravar lixo na fila com sucesso falso.
export const MAX_PROPOSED_VALUE_LENGTH = 1200;
export const MAX_SOURCE_URL_LENGTH = 1200;
export const MAX_EXPLANATION_LENGTH = 1000;

function normalizeCorrectionSourceUrl(
  value: string | undefined,
): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  if (trimmed.length > MAX_SOURCE_URL_LENGTH) {
    throw new Error("A URL da fonte excede o limite permitido.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      "Informe uma URL de fonte válida, começando com https://.",
    );
  }
  if (parsed.username || parsed.password) {
    throw new Error(
      "Informe uma URL de fonte válida, sem usuário ou senha embutidos.",
    );
  }
  const safeUrl = resolveSafeRedirectUrl(trimmed, {
    allowRelative: false,
    allowAnyHttpOrigin: true,
    context: "business-profile-correction-source",
  });
  if (!safeUrl) {
    throw new Error(
      "Informe uma URL de fonte válida, começando com https://.",
    );
  }
  return safeUrl;
}

export const BusinessProfileCorrectionService = {
  async suggest(input: {
    businessId: string;
    fieldCode: BusinessProfileCorrectionField;
    proposedValue: string;
    sourceUrl?: string;
    explanation?: string;
  }): Promise<BusinessProfileCorrectionRecord> {
    const businessId = input.businessId?.trim() ?? "";
    if (!businessId) {
      throw new Error("Não foi possível identificar a empresa.");
    }
    if (
      !BUSINESS_PROFILE_CORRECTION_FIELDS.some(
        (field) => field.id === input.fieldCode,
      )
    ) {
      throw new Error("Selecione um dado válido para corrigir.");
    }
    const proposedValue = input.proposedValue?.trim() ?? "";
    if (!proposedValue) {
      throw new Error("Informe o dado correto.");
    }
    if (proposedValue.length > MAX_PROPOSED_VALUE_LENGTH) {
      throw new Error("O dado correto excede o limite permitido.");
    }
    const explanation = input.explanation?.trim() ?? "";
    if (explanation.length > MAX_EXPLANATION_LENGTH) {
      throw new Error("A explicação excede o limite permitido.");
    }
    const sourceUrl = normalizeCorrectionSourceUrl(input.sourceUrl);

    const { data, error } = await supabase.rpc(
      "create_business_profile_correction",
      {
        p_business_id: businessId,
        p_field_code: input.fieldCode,
        p_proposed_value: proposedValue,
        p_source_url: sourceUrl,
        p_explanation: explanation || null,
      },
    );

    if (error) {
      logger.error("[BusinessProfileCorrectionService] suggest failed:", error);
      throw new Error(correctionErrorMessage(error.message));
    }
    if (!data) throw new Error("Nao foi possivel registrar a sugestao.");

    return data as unknown as BusinessProfileCorrectionRecord;
  },

  async listQueue(
    status: BusinessProfileCorrectionStatus | null = "pending",
    limit: number = BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
    offset = 0,
  ): Promise<BusinessProfileCorrectionQueuePage> {
    const pagination = normalizeBusinessProfileCorrectionQueuePagination(
      limit,
      offset,
    );
    const { data, error } = await supabase.rpc(
      "list_business_profile_correction_queue",
      {
        p_status: status,
        p_limit: pagination.limit,
        p_offset: pagination.offset,
      },
    );

    if (error) {
      logger.error("[BusinessProfileCorrectionService] listQueue failed:", error);
      throw new Error(correctionErrorMessage(error.message));
    }

    const rows = (data ?? []) as unknown as BusinessProfileCorrectionQueueRpcRow[];
    // A RPC devolve total_count em toda linha; numa pagina alem do fim
    // ela devolve uma unica linha sentinela (id nulo) so com o total.
    const items = rows
      .filter((row) => row.id !== null)
      .map(({ total_count: _totalCount, ...item }) => item) as unknown as BusinessProfileCorrectionQueueItem[];
    const total = sanitizeQueueTotal(rows[0]?.total_count, items.length);

    return {
      items,
      total,
      limit: pagination.limit,
      offset: pagination.offset,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
    };
  },

  async resolve(input: {
    correctionId: string;
    status: Exclude<BusinessProfileCorrectionStatus, "pending">;
    adminNotes?: string;
  }): Promise<BusinessProfileCorrectionRecord> {
    const { data, error } = await supabase.rpc(
      "resolve_business_profile_correction",
      {
        p_correction_id: input.correctionId,
        p_status: input.status,
        p_admin_notes: input.adminNotes?.trim() || null,
      },
    );

    if (error) {
      logger.error("[BusinessProfileCorrectionService] resolve failed:", error);
      throw new Error(correctionErrorMessage(error.message));
    }
    if (!data) throw new Error("Nao foi possivel atualizar a sugestao.");

    return data as unknown as BusinessProfileCorrectionRecord;
  },

  async apply(correctionId: string): Promise<BusinessProfileCorrectionRecord> {
    const { data, error } = await supabase.rpc(
      "apply_business_profile_correction",
      { p_correction_id: correctionId },
    );

    if (error) {
      logger.error("[BusinessProfileCorrectionService] apply failed:", error);
      throw new Error(correctionErrorMessage(error.message));
    }
    if (!data) throw new Error("Nao foi possivel aplicar a sugestao.");

    return data as unknown as BusinessProfileCorrectionRecord;
  },

  canAutoApply(fieldCode: BusinessProfileCorrectionField): boolean {
    return (
      BUSINESS_PROFILE_CORRECTION_FIELDS.find((field) => field.id === fieldCode)
        ?.autoApply ?? false
    );
  },
};
