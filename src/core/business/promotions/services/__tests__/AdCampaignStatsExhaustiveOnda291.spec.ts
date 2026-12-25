import { beforeEach, describe, expect, it, vi } from "vitest";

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

function statsRow(id: string) {
  return {
    id,
    status: "active",
    review_status: "approved",
    billing_status: "paid",
    budget_total: "10.00",
    budget_spent: "1.00",
  };
}

describe("AdCampaignAdminService.getStats (onda 291)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMocks.builders.length = 0;
  });

  it("le alem do teto de 1000 linhas paginando ate esgotar", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, i) => statsRow(`c-${i}`));
    const secondPage = [statsRow("c-1000"), statsRow("c-1001")];
    const first = supabaseMocks.queueBuilder({ data: firstPage, error: null });
    const second = supabaseMocks.queueBuilder({ data: secondPage, error: null });

    const stats = await AdCampaignAdminService.getStats();

    expect(stats.total).toBe(1002);
    expect(stats.active).toBe(1002);
    expect(stats.plannedBudget).toBe(10020);
    expect(first.order).toHaveBeenCalledWith("id", { ascending: true });
    expect(first.range).toHaveBeenCalledWith(0, 999);
    expect(second.range).toHaveBeenCalledWith(1000, 1999);
  });

  it("erro numa pagina seguinte aborta sem metrica parcial", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, i) => statsRow(`c-${i}`));
    supabaseMocks.queueBuilder({ data: firstPage, error: null });
    supabaseMocks.queueBuilder({ data: null, error: { message: "falha na pagina 2" } });

    await expect(AdCampaignAdminService.getStats()).rejects.toThrow("falha na pagina 2");
  });

  it("pagina curta encerra sem leitura extra", async () => {
    supabaseMocks.queueBuilder({ data: [statsRow("only")], error: null });

    const stats = await AdCampaignAdminService.getStats();

    expect(stats.total).toBe(1);
    expect(supabaseMocks.mockFrom).toHaveBeenCalledTimes(1);
  });
});
