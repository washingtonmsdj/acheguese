import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryPayload<T> = {
  data: T[] | null;
  error: { message?: string | null } | null;
};

type Builder<T> = PromiseLike<QueryPayload<T>> & {
  select: ReturnType<typeof vi.fn>;
  in: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  range: ReturnType<typeof vi.fn>;
  maybeSingle: ReturnType<typeof vi.fn>;
};

const supabaseMocks = vi.hoisted(() => {
  const builders: Array<Builder<unknown>> = [];
  const mockFrom = vi.fn(() => {
    const builder = builders.shift();
    if (!builder) throw new Error("No query builder queued");
    return builder;
  });

  function queueBuilder<T>(
    payload: QueryPayload<T>,
    maybeSinglePayload: { data: T | null; error: { message?: string | null } | null } = {
      data: null,
      error: null,
    },
  ): Builder<T> {
    const builder = {
      select: vi.fn(() => builder),
      in: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      order: vi.fn(() => builder),
      range: vi.fn(() => builder),
      maybeSingle: vi.fn(async () => maybeSinglePayload),
      then: (resolve: (value: QueryPayload<T>) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(payload).then(resolve, reject),
    } as Builder<T>;

    builders.push(builder as Builder<unknown>);
    return builder;
  }

  return { builders, mockFrom, queueBuilder };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: supabaseMocks.mockFrom,
  },
}));

import { AdRepositorySupabase } from "../AdRepositorySupabase";

function campaignRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "campaign-1",
    owner_business_id: "business-1",
    advertiser_name: "Padaria Central",
    title: "Pao frances em destaque",
    description: "Fresquinho todos os dias.",
    image_url: null,
    cta_label: "Ver empresa",
    cta_url: "/empresas/padaria-central",
    status: "active",
    review_status: "approved",
    billing_status: "paid",
    source: "self_service",
    placement_key: "sidebar_widget",
    priority: 10,
    starts_at: "2026-07-09T00:00:00.000Z",
    ends_at: null,
    created_at: "2026-07-09T00:00:00.000Z",
    updated_at: "2026-07-09T00:00:00.000Z",
    ...overrides,
  };
}

function selectedColumns(builder: Builder<unknown>): string[] {
  return String(builder.select.mock.calls[0]?.[0] ?? "")
    .split(",")
    .map((column) => column.trim());
}

describe("AdRepositorySupabase owner/source (onda 314A empresas2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMocks.builders.length = 0;
  });

  it("entrega segmentada seleciona e mapeia owner_business_id e source", async () => {
    supabaseMocks.queueBuilder({
      data: [{ campaign_id: "campaign-1", location_id: "location-1", target_scope: "district" }],
      error: null,
    });
    const campaignBuilder = supabaseMocks.queueBuilder({
      data: [campaignRow()],
      error: null,
    });

    const result = await new AdRepositorySupabase().findActiveCampaignsByLocationIds(
      "sidebar_widget",
      ["location-1"],
    );

    expect(selectedColumns(campaignBuilder)).toContain("owner_business_id");
    expect(selectedColumns(campaignBuilder)).toContain("source");
    expect(result[0]?.owner_business_id).toBe("business-1");
    expect(result[0]?.source).toBe("self_service");
  });

  it("entrega generica de plataforma preserva source=platform sem dono inventado", async () => {
    const campaignBuilder = supabaseMocks.queueBuilder({
      data: [campaignRow({ owner_business_id: null, source: "platform" })],
      error: null,
    });
    supabaseMocks.queueBuilder({ data: [], error: null });

    const result = await new AdRepositorySupabase().findGenericCampaigns("sidebar_widget");

    expect(selectedColumns(campaignBuilder)).toContain("owner_business_id");
    expect(selectedColumns(campaignBuilder)).toContain("source");
    expect(result[0]?.owner_business_id).toBeNull();
    expect(result[0]?.source).toBe("platform");
  });

  it("findById tambem entrega owner/source do contrato", async () => {
    const row = campaignRow();
    const campaignBuilder = supabaseMocks.queueBuilder(
      { data: [], error: null },
      { data: row, error: null },
    );
    supabaseMocks.queueBuilder({ data: [], error: null });

    const result = await new AdRepositorySupabase().findById("campaign-1");

    expect(selectedColumns(campaignBuilder)).toContain("owner_business_id");
    expect(selectedColumns(campaignBuilder)).toContain("source");
    expect(result?.owner_business_id).toBe("business-1");
    expect(result?.source).toBe("self_service");
  });
});
