import { shouldEmitFirstPartyAnalytics } from "@/core/privacy/firstPartyAnalyticsConsent";
import { logger } from "@/shared/utils/logger";

export type PublicViewEntityType =
  | "business"
  | "professional"
  | "vaga"
  | "ride"
  | "banner"
  | "banner-click";

interface PublicViewTrackingPayload {
  entityType: PublicViewEntityType;
  entityId: string;
}

// Onda 22: este POST pra função própria roda fora do fetch global do
// cliente Supabase (que ganhou prazo na onda 21) e é aguardado pelo
// chamador — sem signal, uma função que nunca responde deixava a
// promessa pendurada pra sempre. Tracking é best-effort: prazo curto e
// o erro cai no catch que já só registra warn.
export const PUBLIC_VIEW_TRACKING_TIMEOUT_MS = 10_000;

async function postPublicView(payload: PublicViewTrackingPayload): Promise<void> {
  const { PUBLIC_SUPABASE_CONFIG, buildSupabaseFunctionUrl } = await import(
    "@/shared/config/publicSupabase"
  );

  const response = await fetch(buildSupabaseFunctionUrl("track-public-view"), {
    method: "POST",
    signal: AbortSignal.timeout(PUBLIC_VIEW_TRACKING_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      apikey: PUBLIC_SUPABASE_CONFIG.publishableKey,
      Authorization: `Bearer ${PUBLIC_SUPABASE_CONFIG.publishableKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    logger.warn("[PublicViewTrackingService] View tracking rejected", {
      entityType: payload.entityType,
      status: response.status,
    });
  }
}

export const PublicViewTrackingService = {
  async track(entityType: PublicViewEntityType, entityId: string): Promise<void> {
    if (!entityId) return;

    // Contador agregado sem payload de usuário/sessão: categoria explícita
    // fora do gate de eventos identificados (decisão separada no desenho
    // de consentimento first-party). Hoje sempre emite.
    if (!shouldEmitFirstPartyAnalytics("aggregate_counter")) return;

    try {
      await postPublicView({ entityType, entityId });
    } catch (error) {
      logger.warn("[PublicViewTrackingService] View tracking failed", error);
    }
  },
};
