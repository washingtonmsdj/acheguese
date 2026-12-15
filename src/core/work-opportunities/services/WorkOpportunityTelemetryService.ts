import { AnalyticsService } from "@/core/analytics";

export type OpportunityOpenSource = "feed" | "search" | "profile_professions" | "list" | "direct";

export interface OpportunityTelemetryContext {
  opportunityId: string;
  professionalId?: string | null;
  territoryLocationId?: string | null;
  source?: OpportunityOpenSource;
  actorUserId?: string | null;
  actorProfileId?: string | null;
  metadata?: Record<string, unknown>;
}

class WorkOpportunityTelemetryServiceClass {
  private async track(
    eventName: string,
    eventType: "page_view" | "click_directions" | "click_whatsapp" | "share" | "favorite_added",
    context: OpportunityTelemetryContext,
  ): Promise<void> {
    try {
      // Best-effort: o resultado (inclusive erro/suspensão do disjuntor de
      // analytics) é descartado de propósito — nunca vira erro de UI nem
      // segundo log; quem registra a falha é o AnalyticsService.
      await AnalyticsService.trackEvent({
        entity_type: "work_opportunity",
        entity_id: context.opportunityId,
        event_type: eventType,
        event_source: context.source === "search" ? "search" : "web",
        user_id: context.actorUserId ?? undefined,
        session_id: AnalyticsService.getSessionId(),
        metadata: {
          // Metadata do chamador primeiro: os campos canônicos abaixo não
          // podem ser sobrescritos por ela (event_name/source/ids).
          ...(context.metadata ?? {}),
          event_name: eventName,
          source: context.source ?? "direct",
          professional_id: context.professionalId ?? null,
          territory_location_id: context.territoryLocationId ?? null,
          actor_profile_id: context.actorProfileId ?? null,
        },
      });
    } catch {
      // Telemetria nunca propaga: falha aqui não pode quebrar a ação do
      // usuário que a disparou (clique, contato, feedback).
    }
  }

  async trackOpportunityView(context: OpportunityTelemetryContext): Promise<void> {
    await this.track("work_opportunity_view", "page_view", context);
  }

  async trackOpportunityOpen(context: OpportunityTelemetryContext): Promise<void> {
    await this.track("work_opportunity_open", "page_view", context);
  }

  async trackOpportunityClick(context: OpportunityTelemetryContext): Promise<void> {
    await this.track("work_opportunity_click", "click_directions", context);
  }

  async trackProfessionalProfileClick(context: OpportunityTelemetryContext): Promise<void> {
    await this.track("professional_profile_click", "click_directions", context);
  }

  async trackContactStarted(context: OpportunityTelemetryContext): Promise<void> {
    await this.track("work_opportunity_contact_started", "click_whatsapp", context);
  }

  async trackInterestConversion(context: OpportunityTelemetryContext): Promise<void> {
    await this.track("work_opportunity_interest_conversion", "favorite_added", context);
  }

  async trackFeedbackLoopAnswer(
    context: OpportunityTelemetryContext,
    answer: "helped" | "found_someone" | "service_done" | "no_help",
  ): Promise<void> {
    await this.track("work_opportunity_feedback_loop", "share", {
      ...context,
      metadata: {
        ...(context.metadata ?? {}),
        feedback_answer: answer,
      },
    });
  }
}

export const workOpportunityTelemetryService = new WorkOpportunityTelemetryServiceClass();
export { workOpportunityTelemetryService as WorkOpportunityTelemetryService };



