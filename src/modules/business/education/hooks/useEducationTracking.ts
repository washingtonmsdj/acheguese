/**
 * useEducationTracking Hook
 *
 * Hook para facilitar o tracking de eventos em componentes React.
 * Fornece callbacks memoizados para evitar re-renderizacoes desnecessarias.
 *
 * @version 1.0.0
 */

import { useCallback } from 'react';
import { EducationTrackingService } from '@/core/education/services/EducationTrackingService';
import type { EducationNicheKey } from '@/core/education';

export interface UseEducationTrackingOptions {
  educationProfileId: string;
  nicheKey: EducationNicheKey;
  businessDataId?: string;
}

export function useEducationTracking(options: UseEducationTrackingOptions) {
  const { educationProfileId, nicheKey, businessDataId } = options;

  const trackProfileView = useCallback(() => {
    void EducationTrackingService.trackProfileView(
      educationProfileId,
      nicheKey,
      businessDataId,
    );
  }, [educationProfileId, nicheKey, businessDataId]);

  const trackProgramView = useCallback(
    (programId: string) => {
      void EducationTrackingService.trackProgramView(
        educationProfileId,
        nicheKey,
        programId,
        businessDataId,
      );
    },
    [educationProfileId, nicheKey, businessDataId],
  );

  const trackEventView = useCallback(
    (eventId: string) => {
      void EducationTrackingService.trackEventView(
        educationProfileId,
        nicheKey,
        eventId,
        businessDataId,
      );
    },
    [educationProfileId, nicheKey, businessDataId],
  );

  const trackWhatsAppClick = useCallback(() => {
    void EducationTrackingService.trackWhatsAppClick(
      educationProfileId,
      nicheKey,
      businessDataId,
    );
  }, [educationProfileId, nicheKey, businessDataId]);

  const trackEnrollmentCTAClick = useCallback(
    (ctaLabel?: string) => {
      void EducationTrackingService.trackEnrollmentCTAClick(
        educationProfileId,
        nicheKey,
        businessDataId,
        ctaLabel ? { ctaLabel } : undefined,
      );
    },
    [educationProfileId, nicheKey, businessDataId],
  );

  const trackLeadSubmitted = useCallback(
    (
      leadId: string,
      metadata?: {
        hasGuardian?: boolean;
        hasStudent?: boolean;
        desiredGrade?: string;
        desiredShift?: string;
      },
    ) => {
      void EducationTrackingService.trackLeadSubmitted(
        educationProfileId,
        nicheKey,
        leadId,
        businessDataId,
        metadata,
      );
    },
    [educationProfileId, nicheKey, businessDataId],
  );

  const trackEventInterest = useCallback(
    (eventId: string, eventType?: string) => {
      void EducationTrackingService.trackEventInterest(
        educationProfileId,
        nicheKey,
        eventId,
        businessDataId,
        eventType ? { eventType } : undefined,
      );
    },
    [educationProfileId, nicheKey, businessDataId],
  );

  return {
    trackProfileView,
    trackProgramView,
    trackEventView,
    trackWhatsAppClick,
    trackEnrollmentCTAClick,
    trackLeadSubmitted,
    trackEventInterest,
  };
}
