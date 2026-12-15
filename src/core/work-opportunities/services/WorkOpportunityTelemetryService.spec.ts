import { beforeEach, describe, expect, it, vi } from "vitest";

const { trackEvent, getSessionId } = vi.hoisted(() => ({
  trackEvent: vi.fn(),
  getSessionId: vi.fn(() => "session-1"),
}));

vi.mock("@/core/analytics", () => ({
  AnalyticsService: { trackEvent, getSessionId },
}));

import { workOpportunityTelemetryService } from "./WorkOpportunityTelemetryService";

describe("WorkOpportunityTelemetryService (best-effort)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionId.mockReturnValue("session-1");
  });

  it("descarta erro do analytics sem propagar", async () => {
    trackEvent.mockResolvedValue({ data: null, error: "analytics_tracking_suspended" });

    await expect(
      workOpportunityTelemetryService.trackOpportunityView({ opportunityId: "opp-1" }),
    ).resolves.toBeUndefined();
  });

  it("descarta exceção sem propagar", async () => {
    trackEvent.mockRejectedValue(new Error("rede caiu"));

    await expect(
      workOpportunityTelemetryService.trackOpportunityClick({ opportunityId: "opp-1" }),
    ).resolves.toBeUndefined();
  });

  it("metadata do chamador não sobrescreve campos canônicos", async () => {
    trackEvent.mockResolvedValue({ data: "evt-1", error: null });

    await workOpportunityTelemetryService.trackOpportunityView({
      opportunityId: "opp-1",
      professionalId: "pro-1",
      source: "search",
      metadata: {
        event_name: "spoofed",
        source: "direct",
        professional_id: "outro",
        view_path: "opportunity_detail",
      },
    });

    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_type: "work_opportunity",
        entity_id: "opp-1",
        event_source: "search",
        metadata: expect.objectContaining({
          event_name: "work_opportunity_view",
          source: "search",
          professional_id: "pro-1",
          view_path: "opportunity_detail",
        }),
      }),
    );
  });
});
