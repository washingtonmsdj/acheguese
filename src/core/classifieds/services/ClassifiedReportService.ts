import { supabase } from "@/integrations/supabase";
import { REPORT_STATUS, type ReportStatus } from "@/shared/types/constants";
import { trackError } from "@/shared/utils/errorTracking";
import { logger } from "@/shared/utils/logger";
import {
  isReportReason,
  parsePersistedReportStatus,
  type ReportReasonOption,
} from "@/core/moderation/reportReasons";

export type ReportReason =
  | "fraud"
  | "fake"
  | "inappropriate"
  | "spam"
  | "duplicate"
  | "wrong-category"
  | "sold"
  | "other";

export const CLASSIFIED_REPORT_REASON_OPTIONS = [
  { id: "fraud", label: "Fraude ou golpe" },
  { id: "fake", label: "Produto falso" },
  { id: "inappropriate", label: "Conteudo inapropriado" },
  { id: "spam", label: "Spam" },
  { id: "duplicate", label: "Duplicado" },
  { id: "wrong-category", label: "Categoria incorreta" },
  { id: "sold", label: "Ja vendido" },
  { id: "other", label: "Outro" },
] as const satisfies readonly ReportReasonOption<ReportReason>[];

export function isClassifiedReportReason(value: string): value is ReportReason {
  return isReportReason(CLASSIFIED_REPORT_REASON_OPTIONS, value);
}

/**
 * Textos da denuncia (onda 26): description e admin_notes tem o
 * contrato da coluna em 20260714118000 — CHECK apos o trim de 3 a
 * 1000 caracteres na description e de 3 a 2000 nas admin_notes
 * (validadas no G5 20260830040754). A RPC de criacao repete a regra
 * pra description, mas a de moderacao NAO valida nem status nem
 * admin_notes: sem portao no app, texto curto/gigante so morria nas
 * CHECKs da tabela, com erro cru do banco (23514) vazando pro
 * admin/denunciante. Ausencia (undefined/null/branco) e legitima
 * nas duas colunas — o servico ja mandava undefined nesse caso.
 * Nenhum numero novo: 3/1000/2000 sao as CHECKs da propria tabela.
 */
export const CLASSIFIED_REPORT_TEXT_MIN_LENGTH = 3;
export const CLASSIFIED_REPORT_DESCRIPTION_MAX_LENGTH = 1000;
export const CLASSIFIED_REPORT_ADMIN_NOTES_MAX_LENGTH = 2000;

export function assertValidClassifiedReportText(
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
    trimmed.length < CLASSIFIED_REPORT_TEXT_MIN_LENGTH ||
    trimmed.length > maxLength
  ) {
    throw new Error(
      `${campo} precisa ter entre ${CLASSIFIED_REPORT_TEXT_MIN_LENGTH} e ${maxLength} caracteres.`,
    );
  }
}

export function sanitizeClassifiedReportText(
  value: unknown,
  maxLength: number,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, maxLength);
}

const CLASSIFIED_REPORT_MODERATION_STATUSES: readonly string[] = [
  REPORT_STATUS.REVIEWED,
  REPORT_STATUS.RESOLVED,
  REPORT_STATUS.DISMISSED,
];

export function assertValidClassifiedReportModerationStatus(
  value: string,
): void {
  if (!CLASSIFIED_REPORT_MODERATION_STATUSES.includes(value)) {
    throw new Error("Status de moderacao da denuncia e invalido.");
  }
}

export interface ClassifiedReport {
  id: string;
  classified_id: string;
  reporter_id: string;
  reason: ReportReason;
  description: string | null;
  status: Extract<
    ReportStatus,
    | typeof REPORT_STATUS.PENDING
    | typeof REPORT_STATUS.REVIEWED
    | typeof REPORT_STATUS.RESOLVED
    | typeof REPORT_STATUS.DISMISSED
  >;
  created_at: string;
  updated_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  admin_notes: string | null;
}

export interface CreateReportInput {
  classified_id: string;
  reason: ReportReason;
  description?: string;
}

export type ClassifiedReportModerationStatus = Extract<
  ClassifiedReport["status"],
  | typeof REPORT_STATUS.REVIEWED
  | typeof REPORT_STATUS.RESOLVED
  | typeof REPORT_STATUS.DISMISSED
>;

type ClassifiedReportRpcRow = Omit<ClassifiedReport, "reason" | "status"> & {
  reason: string;
  status: string;
};

function mapReport(row: ClassifiedReportRpcRow): ClassifiedReport {
  if (!isClassifiedReportReason(row.reason)) {
    throw new Error("Motivo de denuncia persistido e invalido.");
  }

  return {
    ...row,
    description: sanitizeClassifiedReportText(
      row.description,
      CLASSIFIED_REPORT_DESCRIPTION_MAX_LENGTH,
    ),
    admin_notes: sanitizeClassifiedReportText(
      row.admin_notes,
      CLASSIFIED_REPORT_ADMIN_NOTES_MAX_LENGTH,
    ),
    reason: row.reason,
    status: parsePersistedReportStatus(row.status, [
      REPORT_STATUS.PENDING,
      REPORT_STATUS.REVIEWED,
      REPORT_STATUS.RESOLVED,
      REPORT_STATUS.DISMISSED,
    ]),
  };
}

/**
 * Onda 280: denuncia pendente duplicada bate no indice unico
 * (classified_id, reporter_id) e volta 23505 cru do servidor.
 * Nao e falha transitoria: ja existe denuncia em analise, e
 * "tente mais tarde" seria beco sem saida.
 */
export function isClassifiedReportDuplicateError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505"
  );
}

class ClassifiedReportServiceClass {
  async createReport(input: CreateReportInput): Promise<ClassifiedReport> {
    try {
      if (!isClassifiedReportReason(input.reason)) {
        throw new Error("Motivo de denuncia invalido.");
      }
      assertValidClassifiedReportText(
        input.description,
        "A descricao da denuncia",
        CLASSIFIED_REPORT_DESCRIPTION_MAX_LENGTH,
      );

      const { data, error } = await supabase.rpc("create_classified_report", {
        p_classified_id: input.classified_id,
        p_reason: input.reason,
        p_description: input.description?.trim() || undefined,
      });

      if (error || !data) {
        logger.error("Error creating classified report:", error);
        throw error ?? new Error("Denuncia nao retornada pelo servidor.");
      }

      logger.info("Classified report created:", {
        reportId: data.id,
        classifiedId: input.classified_id,
        reason: input.reason,
      });

      return mapReport(data);
    } catch (error) {
      logger.error("Error in createReport:", error);
      trackError(error as Error, {
        component: "ClassifiedReportService",
        action: "createReport",
      });
      throw error;
    }
  }

  async updateReportStatus(
    reportId: string,
    status: ClassifiedReportModerationStatus,
    adminNotes?: string,
  ): Promise<ClassifiedReport> {
    try {
      assertValidClassifiedReportModerationStatus(status);
      assertValidClassifiedReportText(
        adminNotes,
        "As notas da moderacao",
        CLASSIFIED_REPORT_ADMIN_NOTES_MAX_LENGTH,
      );

      const { data, error } = await supabase.rpc("moderate_classified_report", {
        p_report_id: reportId,
        p_status: status,
        p_admin_notes: adminNotes?.trim() || undefined,
      });

      if (error || !data) {
        logger.error("Error updating classified report:", error);
        throw error ?? new Error("Denuncia nao retornada pelo servidor.");
      }

      return mapReport(data);
    } catch (error) {
      logger.error("Error in updateReportStatus:", error);
      trackError(error as Error, {
        component: "ClassifiedReportService",
        action: "updateReportStatus",
      });
      throw error;
    }
  }

  /**
   * Fila de denuncias de anuncios (onda 280). Ate aqui createReport
   * gravava em classified_reports mas nenhuma tela lia a tabela:
   * badge contava pendentes e o link caia na fila de comentarios
   * (trust_events), entao a denuncia era beco sem saida. Leitura
   * pela policy select_own_or_moderation; erro lanca, nao vira [].
   */
  private reportsTable() {
    return supabase.from("classified_reports");
  }

  async listReports(
    status?: ClassifiedReport["status"],
  ): Promise<ClassifiedReport[]> {
    let query = this.reportsTable()
      .select(
        "id, classified_id, reporter_id, reason, description, status, created_at, updated_at, reviewed_by, reviewed_at, admin_notes",
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) {
      logger.error("Error listing classified reports:", error);
      throw error;
    }
    return ((data ?? []) as ClassifiedReportRpcRow[]).map(mapReport);
  }

  async getPendingReportsCount(): Promise<number> {
    const { count, error } = await this.reportsTable()
      .select("id", { count: "exact", head: true })
      .eq("status", REPORT_STATUS.PENDING);

    if (error) {
      // Onda 280: erro nao e fila vazia — badge some fingindo zero.
      logger.error("Error counting pending reports:", error);
      throw error;
    }

    return count ?? 0;
  }
}

export const classifiedReportService = new ClassifiedReportServiceClass();
