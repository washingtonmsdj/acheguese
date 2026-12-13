import { supabase } from "@/integrations/supabase";
import { REPORT_STATUS, type ReportStatus } from "@/shared/types/constants";
import { trackError } from "@/shared/utils/errorTracking";
import { logger } from "@/shared/utils/logger";
import {
  isReportReason,
  parsePersistedReportStatus,
  type ReportReasonOption,
} from "@/core/moderation/reportReasons";

export type VagaReportReason =
  | "fraud"
  | "fake-company"
  | "inappropriate"
  | "spam"
  | "expired"
  | "misleading"
  | "discrimination"
  | "other";

export const VAGA_REPORT_REASON_OPTIONS = [
  { id: "fraud", label: "Fraude ou golpe" },
  { id: "fake-company", label: "Empresa falsa" },
  { id: "inappropriate", label: "Conteudo inapropriado" },
  { id: "spam", label: "Spam" },
  { id: "expired", label: "Vaga expirada" },
  { id: "misleading", label: "Informacao enganosa" },
  { id: "discrimination", label: "Conteudo discriminatorio" },
  { id: "other", label: "Outro" },
] as const satisfies readonly ReportReasonOption<VagaReportReason>[];

export function isVagaReportReason(value: string): value is VagaReportReason {
  return isReportReason(VAGA_REPORT_REASON_OPTIONS, value);
}

/**
 * Textos da denuncia (onda 25): description e admin_notes tem o
 * contrato da coluna em 20260529103000 — CHECK de 3 a 1000
 * caracteres apos o trim nas DUAS colunas. A RPC de criacao
 * (20260714118000) repete a regra pra description, mas a de
 * moderacao NAO valida nem status nem admin_notes: sem portao no
 * app, texto curto/gigante e status fora do conjunto so morriam
 * nas CHECKs da tabela, com erro cru do banco (23514) vazando pro
 * admin/denunciante. Ausencia (undefined/null/branco) e legitima
 * nas duas colunas — o servico ja mandava undefined nesse caso.
 */
export const VAGA_REPORT_TEXT_MIN_LENGTH = 3;
export const VAGA_REPORT_TEXT_MAX_LENGTH = 1000;

export function assertValidVagaReportText(
  value: string | null | undefined,
  campo: string,
): void {
  if (value === undefined || value === null) return;
  if (typeof value !== "string") {
    throw new Error(`${campo} e invalido.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return;
  if (
    trimmed.length < VAGA_REPORT_TEXT_MIN_LENGTH ||
    trimmed.length > VAGA_REPORT_TEXT_MAX_LENGTH
  ) {
    throw new Error(
      `${campo} precisa ter entre ${VAGA_REPORT_TEXT_MIN_LENGTH} e ${VAGA_REPORT_TEXT_MAX_LENGTH} caracteres.`,
    );
  }
}

export function sanitizeVagaReportText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, VAGA_REPORT_TEXT_MAX_LENGTH);
}

const VAGA_REPORT_MODERATION_STATUSES: readonly string[] = [
  REPORT_STATUS.REVIEWED,
  REPORT_STATUS.RESOLVED,
  REPORT_STATUS.DISMISSED,
];

export function assertValidVagaReportModerationStatus(
  value: string,
): void {
  if (!VAGA_REPORT_MODERATION_STATUSES.includes(value)) {
    throw new Error("Status de moderacao da denuncia e invalido.");
  }
}

export interface VagaReport {
  id: string;
  vaga_id: string;
  reporter_profile_id: string;
  reason: VagaReportReason;
  description: string | null;
  status: Extract<
    ReportStatus,
    | typeof REPORT_STATUS.PENDING
    | typeof REPORT_STATUS.REVIEWED
    | typeof REPORT_STATUS.RESOLVED
    | typeof REPORT_STATUS.DISMISSED
  >;
  reviewed_by_profile_id: string | null;
  reviewed_at: string | null;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateVagaReportInput {
  vagaId: string;
  reason: VagaReportReason;
  description?: string;
}

export type VagaReportModerationStatus = Extract<
  VagaReport["status"],
  | typeof REPORT_STATUS.REVIEWED
  | typeof REPORT_STATUS.RESOLVED
  | typeof REPORT_STATUS.DISMISSED
>;

type VagaReportRpcRow = Omit<VagaReport, "reason" | "status"> & {
  reason: string;
  status: string;
};

function mapReport(row: VagaReportRpcRow): VagaReport {
  if (!isVagaReportReason(row.reason)) {
    throw new Error("Motivo de denuncia persistido e invalido.");
  }

  return {
    ...row,
    description: sanitizeVagaReportText(row.description),
    admin_notes: sanitizeVagaReportText(row.admin_notes),
    reason: row.reason,
    status: parsePersistedReportStatus(row.status, [
      REPORT_STATUS.PENDING,
      REPORT_STATUS.REVIEWED,
      REPORT_STATUS.RESOLVED,
      REPORT_STATUS.DISMISSED,
    ]),
  };
}

export class VagaReportService {
  static async createReport(input: CreateVagaReportInput): Promise<VagaReport> {
    try {
      if (!isVagaReportReason(input.reason)) {
        throw new Error("Motivo de denuncia invalido.");
      }
      assertValidVagaReportText(input.description, "A descricao da denuncia");

      const { data, error } = await supabase.rpc("create_vaga_report", {
        p_vaga_id: input.vagaId,
        p_reason: input.reason,
        p_description: input.description?.trim() || undefined,
      });

      if (error || !data) {
        if (error?.code === "23505") {
          throw new Error("Voce ja enviou uma denuncia para esta vaga.");
        }
        logger.error(
          "[VagaReportService] Erro ao criar denuncia de vaga:",
          error,
        );
        throw error ?? new Error("Denuncia nao retornada pelo servidor.");
      }

      logger.info("[VagaReportService] Denuncia de vaga criada", {
        reportId: data.id,
        vagaId: input.vagaId,
        reason: input.reason,
      });

      return mapReport(data);
    } catch (error) {
      logger.error(
        "[VagaReportService] Erro inesperado ao criar denuncia:",
        error,
      );
      trackError(error as Error, {
        component: "VagaReportService",
        action: "createReport",
      });
      throw error;
    }
  }

  static async updateReportStatus(
    reportId: string,
    status: VagaReportModerationStatus,
    adminNotes?: string,
  ): Promise<VagaReport> {
    try {
      assertValidVagaReportModerationStatus(status);
      assertValidVagaReportText(adminNotes, "As notas da moderacao");

      const { data, error } = await supabase.rpc("moderate_vaga_report", {
        p_report_id: reportId,
        p_status: status,
        p_admin_notes: adminNotes?.trim() || undefined,
      });

      if (error || !data) {
        logger.error(
          "[VagaReportService] Erro ao atualizar denuncia de vaga:",
          error,
        );
        throw error ?? new Error("Denuncia nao retornada pelo servidor.");
      }

      return mapReport(data);
    } catch (error) {
      logger.error(
        "[VagaReportService] Erro inesperado ao atualizar denuncia:",
        error,
      );
      trackError(error as Error, {
        component: "VagaReportService",
        action: "updateReportStatus",
      });
      throw error;
    }
  }
}

export const vagaReportService = VagaReportService;
