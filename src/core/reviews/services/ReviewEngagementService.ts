import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { parsePersistedReportStatus } from "@/core/moderation/reportReasons";
import type {
  ReviewHelpfulnessVote,
  ReviewReportReason,
} from "../types";

/**
 * Textos e status da denuncia de avaliacao (onda 27): description e
 * moderator_notes tem o contrato da coluna em 20260714118000 —
 * CHECK apos o trim de 3 a 1000 caracteres na description e de 3 a
 * 2000 nas moderator_notes (validadas no G5 20260830040754). A RPC
 * de criacao repete a regra da description, mas a de moderacao NAO
 * valida nem status nem moderator_notes: sem portao no app, texto
 * curto/gigante e status fora do conjunto so morriam nas CHECKs da
 * tabela ou no erro codificado do trigger de guarda (22023), vazando
 * erro cru do banco pro admin/denunciante. O status mora na CHECK
 * de 20260425040000 (pending/reviewed/accepted/rejected) e o trigger
 * de guarda so aceita reviewed/accepted/rejected na moderacao —
 * pending e status de nascimento, nunca de moderacao. Ausencia
 * (undefined/null/branco) e legitima nas duas colunas de texto.
 * Nenhum numero novo: 3/1000/2000 sao as CHECKs da propria tabela.
 */
export const REVIEW_REPORT_TEXT_MIN_LENGTH = 3;
export const REVIEW_REPORT_DESCRIPTION_MAX_LENGTH = 1000;
export const REVIEW_REPORT_MODERATOR_NOTES_MAX_LENGTH = 2000;

export function assertValidReviewReportText(
  value: string | null | undefined,
  campo: string,
  maxLength: number,
): void {
  if (value === undefined || value === null) return;
  if (typeof value !== "string") {
    throw new Error(`${campo} e invalido.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return;
  if (
    trimmed.length < REVIEW_REPORT_TEXT_MIN_LENGTH ||
    trimmed.length > maxLength
  ) {
    throw new Error(
      `${campo} precisa ter entre ${REVIEW_REPORT_TEXT_MIN_LENGTH} e ${maxLength} caracteres.`,
    );
  }
}

export function sanitizeReviewReportText(
  value: unknown,
  maxLength: number,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, maxLength);
}

export type ReviewReportStatus =
  | "pending"
  | "reviewed"
  | "accepted"
  | "rejected";

export type ReviewReportModerationStatus = Exclude<
  ReviewReportStatus,
  "pending"
>;

const REVIEW_REPORT_MODERATION_STATUSES: readonly string[] = [
  "reviewed",
  "accepted",
  "rejected",
];

export function assertValidReviewReportModerationStatus(value: string): void {
  if (!REVIEW_REPORT_MODERATION_STATUSES.includes(value)) {
    throw new Error("Status de moderacao da denuncia e invalido.");
  }
}

const REVIEW_REPORT_REASONS: readonly string[] = [
  "spam",
  "offensive",
  "fake",
  "inappropriate",
  "other",
];

export function isReviewReportReason(
  value: string,
): value is ReviewReportReason {
  return REVIEW_REPORT_REASONS.includes(value);
}

export interface ReviewReport {
  id: string;
  review_id: string;
  reporter_profile_id: string;
  reason: ReviewReportReason;
  description: string | null;
  status: ReviewReportStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  moderator_notes: string | null;
  created_at: string;
  updated_at: string;
}

type ReviewReportRpcRow = Omit<ReviewReport, "reason" | "status"> & {
  reason: string;
  status: string;
};

function mapReviewReport(row: ReviewReportRpcRow): ReviewReport {
  if (!isReviewReportReason(row.reason)) {
    throw new Error("Motivo de denuncia persistido e invalido.");
  }

  return {
    ...row,
    description: sanitizeReviewReportText(
      row.description,
      REVIEW_REPORT_DESCRIPTION_MAX_LENGTH,
    ),
    moderator_notes: sanitizeReviewReportText(
      row.moderator_notes,
      REVIEW_REPORT_MODERATOR_NOTES_MAX_LENGTH,
    ),
    reason: row.reason,
    status: parsePersistedReportStatus(row.status, [
      "pending",
      "reviewed",
      "accepted",
      "rejected",
    ]),
  };
}

export interface ReportReviewInput {
  reviewId: string;
  reason: ReviewReportReason;
  description?: string;
}

export interface ModerateReviewReportInput {
  reportId: string;
  status: ReviewReportModerationStatus;
  moderatorNotes?: string;
}

export interface SetReviewHelpfulnessInput {
  reviewId: string;
  voterProfileId: string;
  isHelpful: boolean;
}

export class ReviewEngagementService {
  static async reportReview(input: ReportReviewInput): Promise<{ id: string }> {
    if (!isReviewReportReason(input.reason)) {
      throw new Error("Motivo de denuncia invalido.");
    }
    assertValidReviewReportText(
      input.description,
      "A descricao da denuncia",
      REVIEW_REPORT_DESCRIPTION_MAX_LENGTH,
    );

    const { data, error } = await supabase.rpc("create_review_report", {
      p_description: input.description?.trim() || undefined,
      p_reason: input.reason,
      p_review_id: input.reviewId,
    });

    if (error) {
      logger.error("ReviewEngagementService.reportReview", error, {
        reviewId: input.reviewId,
        reason: input.reason,
      });
      throw error;
    }
    if (!data?.id) throw new Error("Review report command returned no id");
    return { id: data.id };
  }

  static async moderateReport(
    input: ModerateReviewReportInput,
  ): Promise<ReviewReport> {
    assertValidReviewReportModerationStatus(input.status);
    assertValidReviewReportText(
      input.moderatorNotes,
      "As notas da moderacao",
      REVIEW_REPORT_MODERATOR_NOTES_MAX_LENGTH,
    );

    const { data, error } = await supabase.rpc("moderate_review_report", {
      p_report_id: input.reportId,
      p_status: input.status,
      p_moderator_notes: input.moderatorNotes?.trim() || undefined,
    });

    if (error) {
      logger.error("ReviewEngagementService.moderateReport", error, {
        reportId: input.reportId,
        status: input.status,
      });
      throw error;
    }
    if (!data?.id) throw new Error("Review report command returned no report");
    return mapReviewReport(data);
  }

  static async setHelpfulness(
    input: SetReviewHelpfulnessInput,
  ): Promise<ReviewHelpfulnessVote> {
    const { data, error } = await supabase.rpc("set_review_helpfulness", {
      p_is_helpful: input.isHelpful,
      p_review_id: input.reviewId,
      p_voter_profile_id: input.voterProfileId,
    });

    if (error) {
      logger.error("ReviewEngagementService.setHelpfulness", error, {
        reviewId: input.reviewId,
      });
      throw error;
    }
    if (!data || typeof data !== "object") {
      throw new Error("Review helpfulness command returned no vote");
    }

    return data as unknown as ReviewHelpfulnessVote;
  }

  static async getCurrentHelpfulness(
    reviewId: string,
    voterProfileId: string,
  ): Promise<boolean | null> {
    const { data, error } = await supabase.rpc(
      "get_current_review_helpfulness",
      {
        p_review_id: reviewId,
        p_voter_profile_id: voterProfileId,
      },
    );

    if (error) {
      logger.error("ReviewEngagementService.getCurrentHelpfulness", error, {
        reviewId,
      });
      throw error;
    }
    return data ?? null;
  }
}
