import { beforeEach, describe, expect, it, vi } from "vitest";

import { communityAlertService } from "@/core/community/alerts/services/CommunityAlertService";
import type { CreateAlertPayload } from "@/core/community/alerts/domain/types";

const mocks = vi.hoisted(() => ({ createAlert: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/core/community/services/CommunityRpcService", () => ({
  CommunityRpcService: { createAlert: mocks.createAlert },
}));

const payload: CreateAlertPayload = {
  category: "assalto_em_andamento",
  location_id: "11111111-1111-4111-8111-111111111111",
  description: "Assalto em andamento perto da praça central agora",
  seen_personally: true,
  started_at_approx: "just_now",
  is_happening_now: true,
  still_risky: true,
};

describe("CommunityAlertService.createAlert result honesty", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accepts success only with a non-empty alert_id", async () => {
    mocks.createAlert.mockResolvedValue({ success: true, alert_id: "a1" });
    await expect(communityAlertService.createAlert(payload)).resolves.toEqual({
      success: true,
      alert_id: "a1",
    });
  });

  it("never reports success without proof of persistence", async () => {
    for (const malformed of [
      { success: true },
      { success: true, alert_id: "" },
      { success: true, alert_id: 42 },
      {},
      null,
      "ok",
    ]) {
      mocks.createAlert.mockResolvedValue(malformed);
      await expect(
        communityAlertService.createAlert(payload),
      ).resolves.toMatchObject({ error: "internal_error" });
    }
  });

  it("passes through known RPC error codes, rejects unknown ones", async () => {
    mocks.createAlert.mockResolvedValue({ error: "rate_limit_exceeded" });
    await expect(communityAlertService.createAlert(payload)).resolves.toEqual({
      error: "rate_limit_exceeded",
    });

    mocks.createAlert.mockResolvedValue({ error: "something_new" });
    await expect(
      communityAlertService.createAlert(payload),
    ).resolves.toMatchObject({ error: "internal_error" });
  });
});
