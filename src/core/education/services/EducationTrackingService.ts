/**
 * EducationTrackingService
 *
 * Servico centralizado para tracking de eventos do dominio Education.
 * Persistencia de analytics pertence a core/education.
 */

import { supabase } from '@/integrations/supabase';
import { shouldEmitFirstPartyAnalytics } from '@/core/privacy/firstPartyAnalyticsConsent';
import { EDUCATION_SESSION_STORAGE_KEY } from '@/core/privacy/analyticsIdentifiers';
import { logger } from '@/shared/utils/logger';
import { secureRandomString } from '@/shared/utils/secureRandom';
import type {
  EducationAnalyticsEventType,
  EducationNicheKey,
} from '@/core/education/contracts';
import { isValidUUID } from '@/shared/utils/validation';

type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface TrackEventOptions {
  educationProfileId: string;
  businessDataId?: string;
  nicheKey: EducationNicheKey;
  eventType: EducationAnalyticsEventType;
  programId?: string;
  educationEventId?: string;
  leadId?: string;
  sourcePage?: string;
  metadata?: Record<string, unknown>;
}

let ephemeralSessionId: string | null = null;

function getSessionId(): string {
  if (typeof window === 'undefined') return 'server-side';

  // sessionStorage pode lançar (modo privado/política do navegador):
  // telemetria degrada para id efêmero em memória, nunca quebra o evento.
  try {
    const key = EDUCATION_SESSION_STORAGE_KEY;
    let sessionId = sessionStorage.getItem(key);

    if (!sessionId) {
      sessionId = `${Date.now()}-${secureRandomString(12)}`;
      sessionStorage.setItem(key, sessionId);
    }

    return sessionId;
  } catch {
    ephemeralSessionId ??= `${Date.now()}-${secureRandomString(12)}`;
    return ephemeralSessionId;
  }
}

// Falha de telemetria não pode virar flood de log/Sentry (logger.warn em
// produção captura mensagem): no máximo um warn por janela, com a contagem
// de falhas suprimidas no warn seguinte.
const FAILURE_WARN_WINDOW_MS = 60_000;
let lastFailureWarnAt = 0;
let suppressedFailureCount = 0;

function warnTrackingFailure(message: string, error: unknown): void {
  const now = Date.now();
  if (now - lastFailureWarnAt < FAILURE_WARN_WINDOW_MS) {
    suppressedFailureCount += 1;
    return;
  }
  const suppressed = suppressedFailureCount;
  lastFailureWarnAt = now;
  suppressedFailureCount = 0;
  logger.warn(suppressed > 0 ? `${message} (+${suppressed} suprimidas)` : message, error);
}

export const EducationTrackingService = {
  async trackEvent(options: TrackEventOptions): Promise<void> {
    // Gate de consentimento first-party (desligado por desenho; ver
    // firstPartyAnalyticsConsent). Suprimido: sem insert e sem mintar
    // education_session_id.
    if (!shouldEmitFirstPartyAnalytics('identified_event')) return;

    try {
      if (!isValidUUID(options.educationProfileId)) return;
      if (options.programId && !isValidUUID(options.programId)) return;
      if (options.educationEventId && !isValidUUID(options.educationEventId)) return;
      if (options.leadId && !isValidUUID(options.leadId)) return;

      // Awaited de propósito: a promessa do serviço só resolve depois do
      // insert, e rejeição da rede cai no catch abaixo — sem isso o
      // .then() solto gerava unhandled rejection. Quem chama em UI usa
      // void (fire-and-forget no chamador, contrato honesto aqui).
      const { error } = await supabase
        .from('education_analytics_events')
        .insert({
          education_profile_id: options.educationProfileId,
          business_data_id: options.businessDataId ?? null,
          niche_key: options.nicheKey,
          event_type: options.eventType,
          program_id: options.programId ?? null,
          education_event_id: options.educationEventId ?? null,
          lead_id: options.leadId ?? null,
          source_page:
            options.sourcePage ??
            (typeof window !== 'undefined' ? window.location.pathname : null),
          session_id: getSessionId(),
          metadata: (options.metadata ?? {}) as Json,
        });

      if (error) {
        warnTrackingFailure('[EducationTrackingService] Failed to track event:', error);
      }
    } catch (err) {
      warnTrackingFailure('[EducationTrackingService] Error tracking event:', err);
    }
  },

  async trackProfileView(
    educationProfileId: string,
    nicheKey: EducationNicheKey,
    businessDataId?: string,
  ): Promise<void> {
    await this.trackEvent({ educationProfileId, businessDataId, nicheKey, eventType: 'profile_view' });
  },

  async trackProgramView(
    educationProfileId: string,
    nicheKey: EducationNicheKey,
    programId: string,
    businessDataId?: string,
  ): Promise<void> {
    await this.trackEvent({ educationProfileId, businessDataId, nicheKey, eventType: 'program_view', programId });
  },

  async trackEventView(
    educationProfileId: string,
    nicheKey: EducationNicheKey,
    educationEventId: string,
    businessDataId?: string,
  ): Promise<void> {
    await this.trackEvent({ educationProfileId, businessDataId, nicheKey, eventType: 'event_view', educationEventId });
  },

  async trackWhatsAppClick(
    educationProfileId: string,
    nicheKey: EducationNicheKey,
    businessDataId?: string,
  ): Promise<void> {
    await this.trackEvent({ educationProfileId, businessDataId, nicheKey, eventType: 'whatsapp_click' });
  },

  async trackEnrollmentCTAClick(
    educationProfileId: string,
    nicheKey: EducationNicheKey,
    businessDataId?: string,
    metadata?: { ctaLabel?: string },
  ): Promise<void> {
    await this.trackEvent({ educationProfileId, businessDataId, nicheKey, eventType: 'enrollment_cta_click', metadata });
  },

  async trackLeadSubmitted(
    educationProfileId: string,
    nicheKey: EducationNicheKey,
    leadId: string,
    businessDataId?: string,
    metadata?: {
      hasGuardian?: boolean;
      hasStudent?: boolean;
      desiredGrade?: string;
      desiredShift?: string;
    },
  ): Promise<void> {
    await this.trackEvent({ educationProfileId, businessDataId, nicheKey, eventType: 'lead_submitted', leadId, metadata });
  },

  async trackEventInterest(
    educationProfileId: string,
    nicheKey: EducationNicheKey,
    educationEventId: string,
    businessDataId?: string,
    metadata?: { eventType?: string },
  ): Promise<void> {
    await this.trackEvent({ educationProfileId, businessDataId, nicheKey, eventType: 'event_interest', educationEventId, metadata });
  },
};
