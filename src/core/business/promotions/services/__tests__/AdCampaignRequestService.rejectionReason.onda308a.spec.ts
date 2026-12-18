import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => {
  const mockRange = vi.fn();
  const mockOrder = vi.fn(() => ({ order: mockOrder, range: mockRange }));
  const mockEq = vi.fn(() => ({ order: mockOrder }));
  const mockSelect = vi.fn(() => ({ eq: mockEq }));
  const mockFrom = vi.fn(() => ({ select: mockSelect }));
  const mockRpc = vi.fn();
  return { mockEq, mockFrom, mockOrder, mockRange, mockRpc, mockSelect };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: supabaseMocks.mockFrom,
    rpc: supabaseMocks.mockRpc,
  },
}));

import { AdCampaignRequestService } from "../AdCampaignRequestService";

describe("AdCampaignRequestService — rejection_reason no summary do gestor (onda 308A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lista do gestor busca e entrega o motivo da rejeição", async () => {
    supabaseMocks.mockRange.mockResolvedValueOnce({
      data: [
        {
          id: "campaign-1",
          review_status: "rejected",
          rejection_reason: "Imagem sem relacao com a empresa.",
        },
      ],
      error: null,
    });

    const result = await AdCampaignRequestService.listBusinessCampaigns("business-1");

    const selectedColumns = String(supabaseMocks.mockSelect.mock.calls[0]?.[0] ?? "");
    expect(selectedColumns.split(",")).toContain("rejection_reason");
    expect(result[0]?.rejection_reason).toBe("Imagem sem relacao com a empresa.");
  });
});
