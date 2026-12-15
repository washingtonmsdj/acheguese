import { ConsentService } from "./services/ConsentService";

/**
 * Gate de consentimento para analytics first-party — DESLIGADO por desenho.
 *
 * Hoje o consentimento "analytics" do banner controla apenas terceiros e
 * telemetria opcional (Vercel Analytics, traces/replay do Sentry, web
 * vitals). Os eventos first-party abaixo emitem sem passar por esse gate:
 *
 * - `AnalyticsService.trackEvent` (`track_analytics_event`, com
 *   `user_id`/`session_id`/metadata) — inclui a telemetria de
 *   work-opportunities, que delega para ele;
 * - `EducationTrackingService.trackEvent` (insert em
 *   `education_analytics_events`, com `session_id`/`lead_id`/metadata).
 *
 * Se essas métricas de negócio rodam sob legítimo interesse ou exigem o
 * consentimento "analytics" é decisão do dono/LGPD (issue #68), não desta
 * lane: ligar o gate em silêncio desligaria métricas de lojistas/educação
 * para todo visitante que rejeitou ou ainda não escolheu. Por isso a
 * constante nasce `false` e, desligada, `shouldEmitFirstPartyAnalytics`
 * nem lê o consentimento — o comportamento vigente fica byte a byte igual.
 *
 * Categorias:
 * - `identified_event`: evento com identificador de usuário/sessão/lead ou
 *   metadata comportamental. É o que o gate suprime quando ligado.
 * - `aggregate_counter`: contador agregado sem payload de usuário
 *   (`PublicViewTrackingService` -> `track-public-view`, só
 *   entityType/entityId). Não é suprimido por este gate; incluí-lo ou não
 *   é decisão separada registrada no desenho
 *   (docs/09-reference/governance/privacy/FIRST_PARTY_ANALYTICS_CONSENT_DESIGN.md).
 *
 * Leituras de métricas (getMetrics/getDailyMetrics/getRecentEvents,
 * dashboards) nunca passam pelo gate: consentimento controla emissão,
 * não a leitura agregada de quem é dono do negócio.
 */
export const FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED = false;

/**
 * Código de supressão devolvido ao chamador quando o gate ligado barra um
 * evento. Não é erro: chamador best-effort descarta em silêncio, sem
 * `logger.error` (mesmo contrato do disjuntor de analytics).
 */
export const ANALYTICS_CONSENT_SUPPRESSED_ERROR =
  "analytics_consent_not_granted";

export type FirstPartyAnalyticsCategory =
  | "identified_event"
  | "aggregate_counter";

export type FirstPartyAnalyticsEmission = "emit" | "suppress";

export function resolveFirstPartyAnalyticsEmission(input: {
  category: FirstPartyAnalyticsCategory;
  gateEnabled: boolean;
  analyticsConsentGranted: boolean;
}): FirstPartyAnalyticsEmission {
  if (input.category === "aggregate_counter") return "emit";
  if (!input.gateEnabled) return "emit";
  return input.analyticsConsentGranted ? "emit" : "suppress";
}

export function shouldEmitFirstPartyAnalytics(
  category: FirstPartyAnalyticsCategory = "identified_event",
  gateEnabled: boolean = FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED,
): boolean {
  // Desligado (ou contador agregado): emite sem ler consentimento, para o
  // comportamento atual não mudar nem em custo nem em efeito colateral.
  if (category === "aggregate_counter" || !gateEnabled) return true;

  // Ligado: fail-closed igual ao Vercel/Sentry opcional — sem opt-in
  // explícito "analytics" (rejeitou, ainda não escolheu, storage
  // bloqueado ou payload inválido), o evento identificado não sai.
  return (
    resolveFirstPartyAnalyticsEmission({
      category,
      gateEnabled,
      analyticsConsentGranted:
        ConsentService.hasGrantedLocalConsent("analytics"),
    }) === "emit"
  );
}
