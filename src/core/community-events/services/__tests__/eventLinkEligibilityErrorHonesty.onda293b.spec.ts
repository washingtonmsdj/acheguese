import { beforeEach, describe, expect, it, vi } from "vitest";

import { EventLinkEligibilityService } from "@/core/community-events/services/EventLinkEligibilityService";

const mocks = vi.hoisted(() => ({
  getPublicEventByIdStrict: vi.fn(),
  getEventById: vi.fn(),
  logger: { warn: vi.fn() },
}));

vi.mock("@/core/community-events/services/EventReadService", () => ({
  eventsReadService: {
    getPublicEventByIdStrict: mocks.getPublicEventByIdStrict,
    getEventById: mocks.getEventById,
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: mocks.logger,
}));

describe("EventLinkEligibilityService — erro != inelegível (onda 293B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("erro de leitura propaga em vez de virar false (inelegível)", async () => {
    const readError = new Error("events read failed");
    mocks.getPublicEventByIdStrict.mockRejectedValue(readError);

    await expect(
      EventLinkEligibilityService.isCommunityLinkEligible("event-1"),
    ).rejects.toBe(readError);
    expect(mocks.logger.warn).toHaveBeenCalledWith(
      "Event community link eligibility check failed",
      { eventId: "event-1", error: readError },
    );
  });

  it("evento vigente (resposta strict não-nula) é elegível", async () => {
    mocks.getPublicEventByIdStrict.mockResolvedValue({ id: "event-1" });

    await expect(
      EventLinkEligibilityService.isCommunityLinkEligible("event-1"),
    ).resolves.toBe(true);
  });

  it("evento inexistente ou não-vigente (null strict) é inelegível, sem erro", async () => {
    mocks.getPublicEventByIdStrict.mockResolvedValue(null);

    await expect(
      EventLinkEligibilityService.isCommunityLinkEligible("event-1"),
    ).resolves.toBe(false);
    expect(mocks.logger.warn).not.toHaveBeenCalled();
  });

  it("nunca usa a leitura não-strict que engole erro como null", async () => {
    mocks.getPublicEventByIdStrict.mockResolvedValue({ id: "event-1" });

    await EventLinkEligibilityService.isCommunityLinkEligible("event-1");

    expect(mocks.getPublicEventByIdStrict).toHaveBeenCalledWith("event-1");
    expect(mocks.getEventById).not.toHaveBeenCalled();
  });
});
