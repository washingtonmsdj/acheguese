/**
 * Community Alerts — Configuração centralizada
 *
 * Todos os valores configuráveis ficam aqui.
 * Nenhum valor hardcoded em componentes ou services.
 */

import { isLaunchSurfaceEnabled } from "@/app/config/launchScope";

import type {
  AlertCategory,
  AlertStartedApprox,
  AlertReportReason,
  AlertStatus,
} from "../domain/types";

// ============================================================================
// ATIVAÇÃO — deriva do registry de módulos (SSOT: productModuleRegistry via
// launchScope). Sem flag de env paralela: despausar o módulo no registry é
// o único caminho de ativação.
// ============================================================================

export const COMMUNITY_ALERTS_ENABLED =
  isLaunchSurfaceEnabled("communityAlerts");

// ============================================================================
// EXPIRAÇÃO POR CATEGORIA (em minutos)
// Fonte única do TTL. Não existe espelho na RPC SQL nem coluna
// expires_at: CommunityAlertService deriva a expiração na leitura.
// Se o servidor ganhar expires_at/transição, ele vira a autoridade
// e esta tabela passa a ser só exibição.
// ============================================================================

export const ALERT_EXPIRY_MINUTES: Record<AlertCategory, number> = {
  tiroteio_disparos:          60,
  assalto_em_andamento:       60,
  tentativa_de_invasao:       60,
  incendio_explosao:          90,
  acidente_grave:             90,
  alagamento_deslizamento:    180,
  risco_na_via:               180,
  pessoa_vulneravel_em_risco: 120,
};

// ============================================================================
// LABELS DE CATEGORIA (pt-BR)
// ============================================================================

export const ALERT_CATEGORY_LABELS: Record<AlertCategory, string> = {
  tiroteio_disparos:          "Tiroteio / Disparos",
  assalto_em_andamento:       "Assalto em andamento",
  tentativa_de_invasao:       "Tentativa de invasão",
  incendio_explosao:          "Incêndio / Explosão",
  acidente_grave:             "Acidente grave",
  alagamento_deslizamento:    "Alagamento / Deslizamento",
  risco_na_via:               "Risco na via",
  pessoa_vulneravel_em_risco: "Pessoa vulnerável em risco",
};

/**
 * Única porta de leitura de label por categoria (SSOT). Categoria fora
 * da lista (legado/cast vindo do banco, ex. "security") rotula "Alerta":
 * nunca vaza o slug cru, nunca fica em branco e nunca inventa uma
 * categoria (≠ normalizar p/ risco_na_via, que mentiria p/ a moderação).
 * Indexar ALERT_CATEGORY_LABELS direto com cast é proibido nas
 * superfícies — era o que deixava o badge do admin em branco.
 */
export function getAlertCategoryLabel(
  category: string | null | undefined,
): string {
  if (
    category &&
    Object.prototype.hasOwnProperty.call(ALERT_CATEGORY_LABELS, category)
  ) {
    return ALERT_CATEGORY_LABELS[category as AlertCategory];
  }
  return "Alerta";
}

// ============================================================================
// LABELS DE STATUS (pt-BR) — chaves = ALERT_STATUS_VALUES (domínio)
// ============================================================================

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  ativo:     "Ativo",
  encerrado: "Encerrado",
  expirado:  "Expirado",
  removido:  "Removido",
};

/**
 * Única porta de leitura de label por status (SSOT, mesmo padrão de
 * getAlertCategoryLabel). Status fora da lista (cast de linha legada,
 * homônimo em inglês) rotula "Encerrado": fail-closed, nunca "Ativo".
 * Alias legado (open/active/...) é normalizado no service
 * (_normalizeStatus), não aqui — label não reclassifica status.
 * Indexar ALERT_STATUS_LABELS direto nas superfícies é proibido: era o
 * ternário duplicado card×admin, acoplado ao Record local de cor/variante.
 */
export function getAlertStatusLabel(
  status: string | null | undefined,
): string {
  if (
    status &&
    Object.prototype.hasOwnProperty.call(ALERT_STATUS_LABELS, status)
  ) {
    return ALERT_STATUS_LABELS[status as AlertStatus];
  }
  return ALERT_STATUS_LABELS.encerrado;
}

// ============================================================================
// LABELS DE started_at_approx (pt-BR)
// ============================================================================

export const ALERT_STARTED_APPROX_LABELS: Record<AlertStartedApprox, string> = {
  just_now:   "Agora mesmo",
  minutes_5:  "Há ~5 minutos",
  minutes_15: "Há ~15 minutos",
  minutes_30: "Há ~30 minutos",
  over_30:    "Há mais de 30 minutos",
};

// ============================================================================
// LABELS DE MOTIVO DE REPORT (pt-BR)
// ============================================================================

export const ALERT_REPORT_REASON_LABELS: Record<AlertReportReason, string> = {
  false_alert:        "Alerta falso",
  promotes_crime:     "Promove ou facilita crime",
  identifies_person:  "Identifica ou acusa pessoa",
  monitors_operation: "Monitora operação / fiscalização",
  hate_speech:        "Discurso de ódio",
  spam:               "Spam ou conteúdo repetido",
  other:              "Outro motivo",
};

/**
 * Única porta de leitura de label por motivo de report (SSOT, mesmo
 * padrão de getAlertCategoryLabel/getAlertStatusLabel). Motivo fora da
 * lista (linha legada/cast sem normalização na borda admin) rotula
 * "Motivo não informado": distinto de "Outro motivo" de propósito —
 * fundir com `other` rebaixaria motivo grave fora da taxonomy e
 * esconderia a anomalia do moderador (fail-visible, sem inventar
 * classificação). Indexar ALERT_REPORT_REASON_LABELS direto nas
 * superfícies é proibido: era o badge em branco no review admin.
 * Iterar o Record p/ opções (diálogo) segue legítimo.
 */
export function getAlertReportReasonLabel(
  reason: string | null | undefined,
): string {
  if (
    reason &&
    Object.prototype.hasOwnProperty.call(ALERT_REPORT_REASON_LABELS, reason)
  ) {
    return ALERT_REPORT_REASON_LABELS[reason as AlertReportReason];
  }
  return "Motivo não informado";
}

// ============================================================================
// REGRAS DE NEGÓCIO
// ============================================================================

export const ALERT_RULES = {
  /** Máximo de alertas criados por usuário em 24h */
  MAX_ALERTS_PER_24H: 3,

  /** Janela de deduplicação em minutos (mesma categoria + bairro) */
  DEDUP_WINDOW_MINUTES: 30,

  /** Número de reports para acionar under_review */
  REPORTS_THRESHOLD_REVIEW: 3,

  /** Número de reports para notificação urgente ao moderador */
  REPORTS_THRESHOLD_URGENT: 5,

  /** Mínimo de caracteres na descrição */
  DESCRIPTION_MIN_LENGTH: 20,

  /** Máximo de caracteres na descrição */
  DESCRIPTION_MAX_LENGTH: 280,

  /** Idade mínima da conta em dias para criar alertas */
  MIN_ACCOUNT_AGE_DAYS: 7,

  /** Máximo de tentativas de processamento na fila de notificações */
  NOTIFICATION_MAX_ATTEMPTS: 5,

  /** Timeout de lock do worker de notificações em minutos */
  NOTIFICATION_LOCK_TIMEOUT_MINUTES: 5,
} as const;

// ============================================================================
// TERMOS PROIBIDOS (validação frontend — UX imediato)
// A validação definitiva é server-side via alert_blocked_terms
// ============================================================================

export const ALERT_BLOCKED_TERMS_FRONTEND = [
  "blitz",
  "viatura",
  "fiscalização",
  "lei seca",
  "operação",
  "guarnição",
  "abordagem",
  "perseguição",
  "rota policial",
  "polícia",
  "bope",
  "caveira",
  "pm ",
  " pm",
  "drone policial",
  "agente público",
  "suspeito chamado",
  "mora em",
  "trabalha em",
  "favelado",
];

// ============================================================================
// TEXTO DO MODAL (neutro, profissional)
// ============================================================================

export const ALERT_MODAL_DISCLAIMER = `Use este recurso apenas para riscos reais, atuais e relevantes à comunidade.

Não use para monitorar operações, fiscalizações, perseguições ou movimentações operacionais.

Descreva apenas fatos observáveis, sem acusações, suposições ou identificação de pessoas.

Conteúdos podem ser revisados e removidos pela moderação. Uso indevido pode levar à suspensão do recurso, e alertas falsos ou maliciosos podem gerar bloqueio imediato.`;

export const ALERT_CONFIRMATION_CHECKBOXES = [
  {
    id: "confirm_real",
    label: "Confirmo que este alerta descreve risco real e imediato à comunidade.",
  },
  {
    id: "confirm_no_ops",
    label:
      "Entendo que não posso usar este recurso para monitorar operações, fiscalizações ou acusar pessoas.",
  },
  {
    id: "confirm_consequences",
    label:
      "Alertas falsos podem gerar bloqueio do recurso.",
  },
] as const;
