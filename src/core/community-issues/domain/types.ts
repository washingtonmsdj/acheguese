/**
 * Community Issues - Tipos de dominio
 */

export type IssueCategory =
  | "buraco_via"
  | "calcada_danificada"
  | "iluminacao_publica"
  | "lixo_acumulado"
  | "alagamento_cronico"
  | "arvore_risco"
  | "sinalizacao_danificada"
  | "esgoto_aberto"
  | "pichacao_vandalismo"
  | "outro";

export type IssueStatus =
  | "aberto"
  | "em_analise"
  | "em_andamento"
  | "resolvido"
  | "rejeitado";

export type IssuePriority = "baixa" | "media" | "alta" | "urgente";

export type IssueReportReason =
  | "duplicate"
  | "false_report"
  | "inappropriate_content"
  | "spam"
  | "other";

export interface CommunityIssue {
  id: string;
  author_profile_id: string;
  location_id: string;
  category: IssueCategory;
  status: IssueStatus;
  priority: IssuePriority;
  title: string;
  description: string;
  images?: string[];
  neighborhood: string;
  neighborhood_display: string;
  city: string;
  address_reference?: string;
  support_count: number;
  // Sem comments_count: issue civica nao tem comentarios (nenhuma entidade
  // de comentario referencia issues na linhagem) — o contador nao tinha
  // mantenedor nem consumidor. Decisao registrada na onda 9: campo
  // aposentado no app e congelado no banco (migration 20261212270000).
  report_count: number;
  under_review: boolean;
  removed_at?: string;
  removal_reason?: string;
  resolved_at?: string;
  created_at: string;
  updated_at: string;
}

export type CommunityIssuePublic = Omit<CommunityIssue, "removal_reason" | "under_review">;

export interface CreateIssuePayload {
  category: IssueCategory;
  title: string;
  description: string;
  location_id: string;
  images?: string[];
  address_reference?: string;
  priority?: IssuePriority;
}

export interface UpdateIssuePayload {
  title?: string;
  description?: string;
  images?: string[];
  address_reference?: string;
}

export interface IssueSupport {
  id: string;
  issue_id: string;
  profile_id: string;
  created_at: string;
}

export interface IssueSupportToggleResult {
  supported: boolean;
  new_count: number;
}

export interface CommunityIssueReport {
  id: string;
  issue_id: string;
  reporter_profile_id: string;
  reason: IssueReportReason;
  created_at: string;
}

export interface CreateIssueReportPayload {
  issue_id: string;
  reason: IssueReportReason;
}

export interface IssueFeedFilters {
  location_id?: string;
  location_ids?: string[];
  category?: IssueCategory;
  status?: IssueStatus;
  limit?: number;
}

// Conjunto fechado dos códigos que a RPC create_community_issue devolve
// em jsonb {error} — SSOT runtime + tipo, para o serviço julgar a
// resposta em vez de cast cego (código fora do conjunto = internal_error).
export const ISSUE_RPC_ERRORS = [
  "not_authenticated",
  "profile_not_found",
  "location_id_required",
  "location_not_found",
  "location_must_be_district",
  "verified_residence_required",
  "rate_limit_exceeded",
  "invalid_category",
  "invalid_title_length",
  "invalid_description_length",
  "invalid_address_reference",
  "invalid_priority",
  "invalid_images",
  "duplicate_issue",
  "internal_error",
] as const;

export type IssueRpcError = (typeof ISSUE_RPC_ERRORS)[number];

export interface IssueRpcResult {
  success?: boolean;
  issue_id?: string;
  error?: IssueRpcError;
  detail?: string;
}
