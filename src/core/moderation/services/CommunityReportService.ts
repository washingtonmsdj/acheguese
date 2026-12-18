import { z } from "zod/v3";
import { uuidSchema } from "@/shared/validation/uuidSchema";

import {
  COMMUNITY_REPORT_REASON_OPTIONS,
  isReportReason,
  type CommunityReportReason,
} from "@/core/moderation/reportReasons";
import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { COMMUNITY_RUNTIME_LIMITS } from "@/shared/constants/communityRuntime";

export const COMMUNITY_REPORT_TARGET_TYPES = [
  "post",
  "comment",
  "profile",
  "lost_found_post",
  "lost_found_comment",
  "question",
  "answer",
] as const;

export type CommunityReportTargetType =
  (typeof COMMUNITY_REPORT_TARGET_TYPES)[number];

/**
 * Destino existente no servidor (SSOT do circuito da denuncia):
 * - post/comment: fila admin (admin_pending_*_reports) + RPC
 *   review_community_content_reports aceita somente estes dois alvos.
 * - demais alvos: o insert e aceito e a triagem federada lista o registro,
 *   mas nao existe acao de revisao no servidor (review RPC rejeita com
 *   22023 e UPDATE direto foi revogado). Sao "record_only": o cliente nao
 *   pode prometer revisao para eles ate existir destino server-side.
 */
export const COMMUNITY_REPORT_REVIEWABLE_TARGET_TYPES = [
  "post",
  "comment",
] as const satisfies readonly CommunityReportTargetType[];

export const COMMUNITY_REPORT_RECORD_ONLY_TARGET_TYPES = [
  "profile",
  "lost_found_post",
  "lost_found_comment",
  "question",
  "answer",
] as const satisfies readonly CommunityReportTargetType[];

export type CommunityReportDestination = "moderation_queue" | "record_only";

export function communityReportDestination(
  targetType: CommunityReportTargetType,
): CommunityReportDestination {
  return (
    COMMUNITY_REPORT_REVIEWABLE_TARGET_TYPES as readonly string[]
  ).includes(targetType)
    ? "moderation_queue"
    : "record_only";
}

export interface CommunityReportResult {
  destination: CommunityReportDestination;
}

export interface CommunityReportInput {
  targetType: CommunityReportTargetType;
  targetId: string;
  reason: CommunityReportReason;
  details?: string;
}

const reportInputSchema = z
  .object({
    targetType: z.enum(COMMUNITY_REPORT_TARGET_TYPES),
    targetId: uuidSchema(),
    reason: z
      .string()
      .refine(
        (reason) => isReportReason(COMMUNITY_REPORT_REASON_OPTIONS, reason),
        "invalid_community_report_reason",
      ),
    details: z.string().trim().max(2000).optional(),
  })
  .strict();

type SupabaseErrorLike = {
  message?: string;
  code?: string;
};

function toPublicReportError(error: SupabaseErrorLike): Error {
  switch (error.code) {
    case "23505":
      return new Error("Voce ja enviou uma denuncia para este conteudo.");
    case "P0001":
      return new Error("Limite diario de denuncias atingido.");
    case "42501":
      return new Error("Seu perfil nao pode denunciar este conteudo.");
    case "22023":
      return new Error("Os dados da denuncia sao invalidos.");
    case "P0002":
      return new Error("O conteudo denunciado nao existe mais.");
    default:
      return new Error("Nao foi possivel enviar a denuncia.");
  }
}

/**
 * Denuncia cujo alvo nao tem acao de revisao no servidor (perfil, achados
 * e perdidos, pergunta, resposta). Leitura pela policy existente
 * community_reports_select_own_or_admin (admin ve todas); nenhuma escrita:
 * UPDATE direto foi revogado e a RPC de revisao so aceita post/comment.
 * Fecha a visibilidade (triagem federada -> fila) sem fingir resolucao.
 * Mora neste servico: e o dono SSOT da tabela community_reports.
 */
export const COMMUNITY_REPORT_PENDING_STATUSES = [
  "pending",
  "under_review",
] as const;

export type CommunityReportPendingStatus =
  (typeof COMMUNITY_REPORT_PENDING_STATUSES)[number];

export interface PendingRecordOnlyReport {
  id: string;
  targetType: CommunityReportTargetType;
  targetId: string;
  reason: string;
  description: string | null;
  status: CommunityReportPendingStatus;
  reporterProfileId: string;
  createdAt: string;
}

type RecordOnlyReportRow = {
  id: string;
  target_type: string;
  target_id: string;
  reason: string;
  description: string | null;
  status: string;
  reporter_profile_id: string;
  created_at: string;
};

function mapRecordOnlyReport(
  row: RecordOnlyReportRow,
): PendingRecordOnlyReport | null {
  if (
    !(COMMUNITY_REPORT_RECORD_ONLY_TARGET_TYPES as readonly string[]).includes(
      row.target_type,
    ) ||
    (row.status !== "pending" && row.status !== "under_review")
  ) {
    return null;
  }
  return {
    id: row.id,
    targetType: row.target_type as CommunityReportTargetType,
    targetId: row.target_id,
    reason: row.reason,
    description: row.description?.trim() ? row.description : null,
    status: row.status,
    reporterProfileId: row.reporter_profile_id,
    createdAt: row.created_at,
  };
}

class CommunityReportService {
  async report(input: CommunityReportInput): Promise<CommunityReportResult> {
    const parsed = reportInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error("Os dados da denuncia sao invalidos.");
    }

    const { error } = await supabase.from("community_reports").insert({
      target_type: parsed.data.targetType,
      target_id: parsed.data.targetId,
      reason: parsed.data.reason,
      description: parsed.data.details || null,
    });

    if (error) {
      logger.error("CommunityReportService.report", error, {
        targetType: parsed.data.targetType,
        errorCode: error.code,
      });
      throw toPublicReportError(error);
    }

    return { destination: communityReportDestination(parsed.data.targetType) };
  }

  async listPendingRecordOnlyReports({
    offset,
    pageSize,
  }: {
    offset: number;
    pageSize: number;
  }): Promise<{
    items: PendingRecordOnlyReport[];
    nextPage?: number;
  }> {
    const maxOffset = COMMUNITY_RUNTIME_LIMITS.MODERATION_QUEUE_OFFSET_MAX;
    if (offset > maxOffset) return { items: [] };

    const boundedOffset = Math.min(
      Math.max(Number.isFinite(offset) ? Math.trunc(offset) : 0, 0),
      maxOffset,
    );
    const boundedPageSize = Math.min(
      Math.max(Number.isFinite(pageSize) ? Math.trunc(pageSize) : 1, 1),
      COMMUNITY_RUNTIME_LIMITS.MODERATION_QUEUE_PAGE_SIZE,
    );
    const { data, error, count } = await supabase
      .from("community_reports")
      .select(
        "id,target_type,target_id,reason,description,status,reporter_profile_id,created_at",
        { count: "exact" },
      )
      .in("target_type", [...COMMUNITY_REPORT_RECORD_ONLY_TARGET_TYPES])
      .in("status", ["pending", "under_review"])
      .order("created_at", { ascending: false })
      .range(boundedOffset, boundedOffset + boundedPageSize - 1);

    if (error) throw error;

    const rows = (data ?? []) as unknown as RecordOnlyReportRow[];
    const nextOffset = boundedOffset + rows.length;

    return {
      items: rows
        .map(mapRecordOnlyReport)
        .filter((item): item is PendingRecordOnlyReport => item !== null),
      nextPage:
        count && nextOffset < count && nextOffset <= maxOffset
          ? nextOffset
          : undefined,
    };
  }
}

export const communityReportService = new CommunityReportService();
