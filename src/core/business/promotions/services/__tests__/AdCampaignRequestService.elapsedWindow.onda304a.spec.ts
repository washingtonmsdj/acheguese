import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: supabaseMocks.mockRpc, from: vi.fn() },
}));

import { AdCampaignRequestService } from "../AdCampaignRequestService";

function input(overrides: Record<string, unknown> = {}) {
  return {
    ownerBusinessId: "business-1",
    advertiserName: "Padaria Central",
    title: "Pao frances em destaque",
    description: "Fresquinho todos os dias para o bairro.",
    placementKey: "sidebar_widget" as const,
    startsAt: "2026-12-10",
    territoryRefId: "location-1",
    territoryType: "district" as const,
    ...overrides,
  };
}

describe("AdCampaignRequestService janela ja encerrada (onda 304A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T15:00:00.000Z"));
    supabaseMocks.mockRpc.mockResolvedValue({ data: "campaign-1", error: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("recusa fim em dia ja passado sem chamar o RPC", async () => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign(input({ endsAt: "2026-12-17" })),
    ).rejects.toThrow(/data final.*já passou/i);
    expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
  });

  it("recusa fim exatamente agora (entrega exige ends_at > agora)", async () => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign(
        input({ endsAt: "2026-12-18T15:00:00.000Z" }),
      ),
    ).rejects.toThrow(/data final.*já passou/i);
    expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
  });

  it("aceita fim futuro", async () => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign(input({ endsAt: "2026-12-25" })),
    ).resolves.toBe("campaign-1");
    expect(supabaseMocks.mockRpc).toHaveBeenCalledTimes(1);
  });

  it("aceita inicio no passado sem data final (comeca na aprovacao)", async () => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign(input({ endsAt: null })),
    ).resolves.toBe("campaign-1");
    expect(supabaseMocks.mockRpc).toHaveBeenCalledTimes(1);
  });
});
