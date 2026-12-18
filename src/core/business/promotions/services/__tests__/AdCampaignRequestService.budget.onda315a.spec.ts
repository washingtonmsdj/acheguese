import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => {
  const mockRange = vi.fn();
  const mockOrder = vi.fn(() => ({ order: mockOrder, range: mockRange }));
  const mockEq = vi.fn(() => ({ order: mockOrder }));
  const mockSelect = vi.fn(() => ({ eq: mockEq }));
  const mockFrom = vi.fn(() => ({ select: mockSelect }));
  return { mockFrom, mockOrder, mockRange };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: supabaseMocks.mockFrom, rpc: vi.fn() },
}));

import { AdCampaignRequestService } from "../AdCampaignRequestService";

function row(budgetTotal: unknown) {
  return {
    id: "campaign-1",
    owner_business_id: "business-1",
    advertiser_name: "Padaria Central",
    advertiser_contact: null,
    title: "Pao frances em destaque",
    description: "Fresquinho todos os dias para o bairro.",
    image_url: null,
    cta_label: null,
    cta_url: null,
    status: "paused",
    review_status: "pending",
    billing_status: "unpaid",
    source: "self_service",
    placement_key: "sidebar_widget",
    priority: 0,
    starts_at: "2026-07-09T00:00:00.000Z",
    ends_at: null,
    budget_total: budgetTotal,
    territory_ref_id: "location-1",
    territory_type: "district",
    created_at: "2026-07-09T00:00:00.000Z",
    updated_at: "2026-07-09T00:00:00.000Z",
  };
}

describe("listBusinessCampaigns — budget_total fail-closed (onda 315A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("numeric do Postgres como string vira numero do contrato", async () => {
    supabaseMocks.mockRange.mockResolvedValueOnce({ data: [row("1500.00")], error: null });

    const result = await AdCampaignRequestService.listBusinessCampaigns("business-1");

    expect(result[0]?.budget_total).toBe(1500);
  });

  it.each([[-50], ["abc"], [10.999], [Number.NaN]])(
    "orcamento invalido %s vira ausencia declarada, nunca numero cru",
    async (budgetTotal) => {
      supabaseMocks.mockRange.mockResolvedValueOnce({ data: [row(budgetTotal)], error: null });

      const result = await AdCampaignRequestService.listBusinessCampaigns("business-1");

      expect(result[0]?.budget_total).toBeNull();
    },
  );

  it("ausencia real e zero valido seguem distintos", async () => {
    supabaseMocks.mockRange.mockResolvedValueOnce({
      data: [row(null), { ...row(0), id: "campaign-2" }],
      error: null,
    });

    const result = await AdCampaignRequestService.listBusinessCampaigns("business-1");

    expect(result[0]?.budget_total).toBeNull();
    expect(result[1]?.budget_total).toBe(0);
  });
});
