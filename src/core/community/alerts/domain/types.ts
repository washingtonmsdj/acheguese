/**
 * Community Alerts - Tipos de dominio
 */

/**
 * Lista runtime única das categorias de alerta comunitário.
 * O tipo deriva dela; TTL/labels (alertConfig) são Record exaustivos e
 * service/schema/admin consomem esta lista — não recriar a enumeração.
 * O check SQL de community_alerts.type é o espelho server-side dela.
 * (A enumeração divergente e morta de core/taxonomy/categories —
 * security/traffic/... — foi removida na onda 17, com spec-guarda.)
 */
export const ALERT_CATEGORY_VALUES = [
  "tiroteio_disparos",
  "assalto_em_andamento",
  "tentativa_de_invasao",
  "incendio_explosao",
  "acidente_grave",
  "alagamento_deslizamento",
  "risco_na_via",
  "pessoa_vulneravel_em_risco",
] as const;

export type AlertCategory = (typeof ALERT_CATEGORY_VALUES)[number];

/**
 * Lista runtime única dos status de alerta comunitário.
 * O tipo deriva dela; labels (alertConfig) são Record exaustivo e
 * service/filtro admin consomem esta lista — não recriar a enumeração.
 * O CHECK SQL de community_alerts.status (migration de reparo
 * 20260825234410) é o espelho server-side dela; os aliases legados
 * pré-CHECK vivem só no mapa de _normalizeStatus, espelhando o CASE
 * daquela migration. (shared/types/global.constants e core/alerts têm
 * um AlertStatus homônimo em inglês — active/resolved/... — de outro
 * domínio; cancelled/dismissed não são status daqui.)
 */
export const ALERT_STATUS_VALUES = [
  "ativo",
  "encerrado",
  "expirado",
  "removido",
] as const;

export type AlertStatus = (typeof ALERT_STATUS_VALUES)[number];

/**
 * Listas runtime únicas de started_at_approx e do motivo de denúncia
 * (onda 18, mesmo padrão da categoria). O tipo deriva da lista; labels
 * (alertConfig) são Record exaustivos e schema/portão de escrita
 * consomem a lista — não recriar a enumeração. Sem CHECK SQL dos dois
 * conjuntos: o cliente é o único executor.
 */
export const ALERT_STARTED_APPROX_VALUES = [
  "just_now",
  "minutes_5",
  "minutes_15",
  "minutes_30",
  "over_30",
] as const;

export type AlertStartedApprox =
  (typeof ALERT_STARTED_APPROX_VALUES)[number];

export type AlertAuditAction =
  | "created"
  | "updated"
  | "ended"
  | "removed"
  | "reported"
  | "expired"
  | "reviewed_cleared";

export const ALERT_REPORT_REASON_VALUES = [
  "false_alert",
  "promotes_crime",
  "identifies_person",
  "monitors_operation",
  "hate_speech",
  "spam",
  "other",
] as const;

export type AlertReportReason =
  (typeof ALERT_REPORT_REASON_VALUES)[number];

export interface AlertTrustSnapshot {
  phone_verified: boolean;
  account_age_days: number;
  active_strikes: number;
  eligibility_passed: boolean;
  checked_at: string;
}

export interface CommunityAlert {
  id: string;
  author_user_id: string;
  author_profile_id: string;
  category: AlertCategory;
  status: AlertStatus;
  location_id: string;
  latitude: number | null;
  longitude: number | null;
  neighborhood: string | null;
  neighborhood_display: string | null;
  city: string | null;
  description: string;
  /**
   * Declaração do autor na criação (CreateAlertPayload). A RPC vigente
   * create_community_alert descarta esses 4 campos e community_alerts
   * não tem as colunas, então na leitura eles são null = desconhecido
   * (onda 27) — nunca fabricar true/"just_now" a partir do status.
   * Persistir (colunas + RPC) é pós-#660; aí o null vira o valor real.
   */
  seen_personally: boolean | null;
  started_at_approx: AlertStartedApprox | null;
  is_happening_now: boolean | null;
  still_risky: boolean | null;
  expires_at: string;
  trust_snapshot: AlertTrustSnapshot;
  report_count: number;
  under_review: boolean;
  edit_count: number;
  created_at: string;
  updated_at: string;
  ended_at?: string;
  removed_at?: string;
  removal_reason?: string;
}

export type CommunityAlertPublic = Omit<
  CommunityAlert,
  "author_user_id" | "trust_snapshot" | "removal_reason" | "under_review" | "neighborhood"
>;

export interface CreateAlertPayload {
  category: AlertCategory;
  location_id: string;
  description: string;
  seen_personally: boolean;
  started_at_approx: AlertStartedApprox;
  is_happening_now: boolean;
  still_risky: boolean;
}

export interface UpdateAlertPayload {
  description?: string;
  still_risky?: boolean;
}

export interface CommunityAlertReport {
  id: string;
  alert_id: string;
  reporter_id: string;
  reason: AlertReportReason;
  created_at: string;
}

export interface CreateAlertReportPayload {
  alert_id: string;
  reason: AlertReportReason;
}

export interface CommunityAlertAudit {
  id: string;
  alert_id: string;
  actor_id: string;
  action_type: AlertAuditAction;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface AlertNotificationQueueItem {
  id: string;
  alert_id: string;
  neighborhood: string;
  city: string;
  processed: boolean;
  attempt_count: number;
  processing_started_at?: string;
  processed_at?: string;
  last_error?: string;
  created_at: string;
}

/**
 * Lista runtime única dos códigos de erro de create_community_alert
 * (onda 20, mesmo padrão de categoria/started/motivo/status). O tipo
 * deriva dela e RPC_ERROR_MESSAGES (useCreateAlert) é Record exaustivo
 * — não recriar a enumeração. A fonte server-side é a definição
 * vigente da RPC (migration 20260713151000, última CREATE OR REPLACE
 * completa; 20260825234632 só troca o resolvedor de perfil): dela vêm
 * location_must_be_locality, verified_residence_required e
 * invalid_title_length, que faltavam aqui e caíam no erro genérico do
 * modal. phone_not_verified/account_too_new/blocked_content não têm
 * produtor no repo e location_must_be_district só existe na migration
 * substituída 20260419141000; ficam como legado porque as migrations
 * seguem pendentes (#660) e a versão aplicada não está certificada —
 * caem quando o #660 certificar a definição aplicada. Código novo no
 * servidor sem entrar aqui volta a cair no genérico: a spec
 * useCreateAlert.rpcErrorSsot lê a migration vigente e trava isso.
 */
export const ALERT_RPC_ERROR_VALUES = [
  "not_authenticated",
  "phone_not_verified",
  "account_too_new",
  "profile_not_found",
  "location_id_required",
  "location_not_found",
  "location_must_be_locality",
  "location_must_be_district",
  "verified_residence_required",
  "rate_limit_exceeded",
  "invalid_category",
  "invalid_title_length",
  "invalid_description_length",
  "blocked_content",
  "duplicate_alert",
  "internal_error",
] as const;

export type AlertRpcError = (typeof ALERT_RPC_ERROR_VALUES)[number];

export interface AlertRpcResult {
  success?: boolean;
  alert_id?: string;
  error?: AlertRpcError;
  detail?: string;
  count?: number;
  days?: number;
  length?: number;
}

export interface AlertFeedFilters {
  location_id?: string;
  location_ids?: string[];
  category?: AlertCategory;
  limit?: number;
}
