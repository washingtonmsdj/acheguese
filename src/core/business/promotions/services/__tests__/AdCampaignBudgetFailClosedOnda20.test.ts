import { beforeEach, describe, expect, it, vi } from "vitest";

// Pagamentos onda 20: orcamento de campanha de anuncios cru na leitura
// do admin. AdCampaignAdminService.toNumber convertia invalido para 0
// (orcamento sujo do banco virava "R$ 0" fabricado), deixava negativo
// e >2 casas passarem e somava tudo cru nas estatisticas — orcamento
// negativo subtraia do total planejado. Fail-closed pelo SSOT
// parseFareMoney: invalido vira ausencia (null), nunca entra em soma,
// e a linha suja e contada em invalidBudgetRows; ausencia real (null)
// segue null sem contar como invalido.

type QueryPayload<T> = {
  data: T[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

type Builder<T> = PromiseLike<QueryPayload<T>> & {
  select: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  or: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  range: ReturnType<typeof vi.fn>;
};

const supabaseMocks = vi.hoisted(() => {
  const builders: Array<Builder<unknown>> = [];
  const mockRpc = vi.fn();
  const mockFrom = vi.fn(() => {
    const builder = builders.shift();
    if (!builder) throw new Error("No query builder queued");
    return builder;
  });

  function queueBuilder<T>(payload: QueryPayload<T>): Builder<T> {
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      or: vi.fn(() => builder),
      order: vi.fn(() => builder),
      range: vi.fn(() => builder),
      then: (resolve: (value: QueryPayload<T>) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(payload).then(resolve, reject),
    } as Builder<T>;

    builders.push(builder as Builder<unknown>);
    return builder;
  }

  return { builders, mockFrom, mockRpc, queueBuilder };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: supabaseMocks.mockFrom,
    rpc: supabaseMocks.mockRpc,
  },
}));

import { AdCampaignAdminService } from "../AdCampaignAdminService";

const baseRow = {
  id: "campaign-1",
  owner_business_id: "business-1",
  created_by_profile_id: "profile-1",
  advertiser_name: "Padaria Central",
  advertiser_contact: null,
  title: "Pao frances em destaque",
  description: "Fresquinho todos os dias.",
  image_url: null,
  cta_label: "Ver empresa",
  cta_url: "/empresas/padaria-central",
  status: "paused",
  review_status: "pending",
  billing_status: "unpaid",
  source: "self_service",
  placement_key: "sidebar_widget",
  priority: 0,
  starts_at: "2026-07-09T00:00:00.000Z",
  ends_at: null,
  budget_total: "100.00",
  budget_spent: "25.50",
  impressions: 0,
  clicks: 0,
  territory_ref_id: "location-1",
  territory_type: "district",
  approved_at: null,
  approved_by_profile_id: null,
  rejection_reason: null,
  created_at: "2026-07-09T00:00:00.000Z",
  updated_at: "2026-07-09T00:00:00.000Z",
} as const;

describe("orcamento de campanha fail-closed (onda 20)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMocks.builders.length = 0;
  });

  it("orcamento valido (string DECIMAL e numero) segue como antes", async () => {
    supabaseMocks.queueBuilder({ data: [baseRow], error: null, count: 1 });

    const result = await AdCampaignAdminService.listCampaigns();

    expect(result.data[0].budget_total).toBe(100);
    expect(result.data[0].budget_spent).toBe(25.5);
  });

  it("orcamento invalido vira ausencia (null), nunca 0 nem negativo", async () => {
    for (const bad of [-50, "abc", 10.999, Number.NaN, "-5"]) {
      supabaseMocks.queueBuilder({
        data: [{ ...baseRow, budget_total: bad, budget_spent: bad }],
        error: null,
        count: 1,
      });

      const result = await AdCampaignAdminService.listCampaigns();

      expect(result.data[0].budget_total).toBeNull();
      expect(result.data[0].budget_spent).toBeNull();
    }
  });

  it("ausencia real (null no banco) segue null", async () => {
    supabaseMocks.queueBuilder({
      data: [{ ...baseRow, budget_total: null, budget_spent: null }],
      error: null,
      count: 1,
    });

    const result = await AdCampaignAdminService.listCampaigns();

    expect(result.data[0].budget_total).toBeNull();
    expect(result.data[0].budget_spent).toBeNull();
  });

  it("estatisticas somam so valido, nao subtraem e contam linha suja", async () => {
    supabaseMocks.queueBuilder({
      data: [
        { ...baseRow, id: "ok", budget_total: "100.00", budget_spent: "25.50" },
        { ...baseRow, id: "neg", budget_total: -50, budget_spent: "abc" },
        { ...baseRow, id: "frac", budget_total: 10.999, budget_spent: 1 },
        { ...baseRow, id: "sem", budget_total: null, budget_spent: null },
      ],
      error: null,
    });

    const stats = await AdCampaignAdminService.getStats();

    expect(stats.plannedBudget).toBe(100);
    expect(stats.spentBudget).toBe(26.5);
    expect(stats.invalidBudgetRows).toBe(2);
  });

  it("retorno do RPC de estado tambem passa pela fronteira", async () => {
    supabaseMocks.mockRpc.mockResolvedValue({
      data: { ...baseRow, budget_total: -1 },
      error: null,
    });

    const updated = await AdCampaignAdminService.updateCampaignState("campaign-1", {
      priority: 3,
    });

    expect(updated.budget_total).toBeNull();
    expect(updated.budget_spent).toBe(25.5);
  });
});
