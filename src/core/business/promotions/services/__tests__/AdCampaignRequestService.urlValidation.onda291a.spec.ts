import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: supabaseMocks.mockFrom,
    rpc: supabaseMocks.mockRpc,
  },
}));

import {
  AdCampaignRequestService,
  type AdCampaignRequestInput,
} from "../AdCampaignRequestService";

const baseInput: AdCampaignRequestInput = {
  ownerBusinessId: "business-1",
  advertiserName: "Padaria Central",
  title: "Pao frances em destaque",
  description: "Fresquinho todos os dias para o bairro.",
  placementKey: "sidebar_widget",
  startsAt: "2026-07-09",
  territoryRefId: "location-1",
  territoryType: "district",
};

describe("AdCampaignRequestService URL validation (onda 291A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMocks.mockRpc.mockResolvedValue({ data: "campaign-1", error: null });
  });

  it.each([
    ["javascript:alert(1)", "URL do CTA"],
    ["data:text/html;base64,PHNjcmlwdD4=", "URL do CTA"],
    ["//evil.example/phish", "URL do CTA"],
    ["empresa.example/pagina", "URL do CTA"],
    ["https://user:pass@empresa.example/", "URL do CTA"],
  ])("rejects unsafe CTA URL %s before the RPC", async (ctaUrl) => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign({
        ...baseInput,
        ctaLabel: "Ver empresa",
        ctaUrl,
      }),
    ).rejects.toThrow("URL do CTA invalida.");
    expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
  });

  it.each([
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "cdn.example.com/ad.png",
  ])("rejects unsafe image URL %s before the RPC", async (imageUrl) => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign({ ...baseInput, imageUrl }),
    ).rejects.toThrow("URL da imagem invalida.");
    expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
  });

  it("rejects CTA label without URL and URL without label (dead CTA)", async () => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign({
        ...baseInput,
        ctaLabel: "Ver empresa",
      }),
    ).rejects.toThrow("devem ser informados juntos");
    await expect(
      AdCampaignRequestService.requestBusinessCampaign({
        ...baseInput,
        ctaUrl: "/ba/salvador/empresas/padaria-central",
      }),
    ).rejects.toThrow("devem ser informados juntos");
    expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
  });

  it("accepts internal CTA path and https image, preserving both", async () => {
    await AdCampaignRequestService.requestBusinessCampaign({
      ...baseInput,
      ctaLabel: "Ver empresa",
      ctaUrl: "/ba/salvador/pituba/empresas/padaria-central",
      imageUrl: "https://cdn.example.com/ad.png",
    });
    expect(supabaseMocks.mockRpc).toHaveBeenCalledWith("request_ad_campaign", {
      payload: expect.objectContaining({
        cta_label: "Ver empresa",
        cta_url: "/ba/salvador/pituba/empresas/padaria-central",
        image_url: "https://cdn.example.com/ad.png",
      }),
    });
  });

  it("accepts external https CTA and campaign without CTA/image", async () => {
    await AdCampaignRequestService.requestBusinessCampaign({
      ...baseInput,
      ctaLabel: "Pedir agora",
      ctaUrl: "https://empresa.example/pedir",
    });
    await AdCampaignRequestService.requestBusinessCampaign({ ...baseInput });
    expect(supabaseMocks.mockRpc).toHaveBeenCalledTimes(2);
    expect(supabaseMocks.mockRpc.mock.calls[0][1].payload.cta_url).toBe(
      "https://empresa.example/pedir",
    );
    expect(supabaseMocks.mockRpc.mock.calls[1][1].payload.cta_url).toBeUndefined();
    expect(supabaseMocks.mockRpc.mock.calls[1][1].payload.image_url).toBeUndefined();
  });
});
