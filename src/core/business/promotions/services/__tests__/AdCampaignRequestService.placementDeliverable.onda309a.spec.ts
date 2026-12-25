import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(), rpc: supabaseMocks.mockRpc },
}));

import { AdCampaignRequestService } from "../AdCampaignRequestService";
import type { AdPlacementKey } from "@/core/business/promotions/types";

function request(placementKey: AdPlacementKey) {
  return AdCampaignRequestService.requestBusinessCampaign({
    ownerBusinessId: "business-1",
    advertiserName: "Padaria Central",
    title: "Pao frances em destaque",
    description: "Fresquinho todos os dias para o bairro.",
    placementKey,
    startsAt: "2027-01-09",
    territoryRefId: "location-1",
    territoryType: "district",
  });
}

describe("AdCampaignRequestService — placement sem superfície de entrega (onda 309A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMocks.mockRpc.mockResolvedValue({ data: "campaign-1", error: null });
  });

  // banner_top/banner_bottom não têm nenhum consumidor de entrega
  // (useAdDelivery só é chamado com sidebar_widget e feed_sponsored):
  // aceitar a solicitação cria campanha aprovável/pagável que nunca aparece.
  it.each(["banner_top", "banner_bottom"] as const)(
    "recusa %s antes do RPC, sem sucesso falso",
    async (placementKey) => {
      await expect(request(placementKey)).rejects.toThrow(/posição de anúncio/i);
      expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
    },
  );

  it.each(["sidebar_widget", "feed_sponsored"] as const)(
    "aceita %s, que tem superfície de entrega",
    async (placementKey) => {
      await expect(request(placementKey)).resolves.toBe("campaign-1");
      expect(supabaseMocks.mockRpc).toHaveBeenCalledWith("request_ad_campaign", {
        payload: expect.objectContaining({ placement_key: placementKey }),
      });
    },
  );
});
