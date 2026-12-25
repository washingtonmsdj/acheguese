import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Payload = { data: Row[] | null; error: { message: string } | null };

const db = vi.hoisted(() => {
  const state = {
    campaigns: [] as Row[],
    targets: [] as Row[],
    errorFor: null as string | null,
    nullDataFor: null as string | null,
  };

  function makeBuilder(table: string) {
    const filters: Array<{ column: string; values: unknown[] }> = [];
    const orders: Array<{ column: string; ascending: boolean }> = [];
    let range: [number, number] | null = null;

    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn((column: string, value: unknown) => {
        filters.push({ column, values: [value] });
        return builder;
      }),
      in: vi.fn((column: string, values: readonly unknown[]) => {
        filters.push({ column, values: [...values] });
        return builder;
      }),
      order: vi.fn((column: string, options: { ascending: boolean }) => {
        orders.push({ column, ascending: options.ascending });
        return builder;
      }),
      range: vi.fn((from: number, to: number) => {
        range = [from, to];
        return builder;
      }),
      maybeSingle: vi.fn(async () => {
        const payload = execute();
        if (payload.error || payload.data === null) {
          return { data: payload.data?.[0] ?? null, error: payload.error };
        }
        return { data: payload.data[0] ?? null, error: null };
      }),
      then: (resolve: (value: Payload) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(execute()).then(resolve, reject),
    };

    function execute(): Payload {
      if (state.errorFor === table) {
        return { data: null, error: { message: `falha em ${table}` } };
      }
      if (state.nullDataFor === table) {
        return { data: null, error: null };
      }
      const source = table === "ad_campaigns" ? state.campaigns : state.targets;
      let rows = source.filter((row) =>
        filters.every((filter) => filter.values.includes(row[filter.column])),
      );
      rows = [...rows].sort((a, b) => {
        for (const { column, ascending } of orders) {
          const av = a[column];
          const bv = b[column];
          if (av === bv) continue;
          if (av === null || av === undefined) return ascending ? 1 : -1;
          if (bv === null || bv === undefined) return ascending ? -1 : 1;
          const cmp = (av as string | number) < (bv as string | number) ? -1 : 1;
          return ascending ? cmp : -cmp;
        }
        return 0;
      });
      // Teto PostgREST: sem .range(), no máximo 1000 linhas, sem erro.
      rows = range ? rows.slice(range[0], range[1] + 1) : rows.slice(0, 1000);
      return { data: rows, error: null };
    }

    return builder;
  }

  return { state, from: vi.fn((table: string) => makeBuilder(table)) };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: db.from },
}));

import { AdRepositorySupabase } from "../AdRepositorySupabase";

function campaign(id: string, priority: number): Row {
  return {
    id,
    advertiser_name: `Anunciante ${id}`,
    title: `Campanha ${id}`,
    description: null,
    image_url: null,
    cta_label: "Ver",
    cta_url: "/empresas/x",
    status: "active",
    review_status: "approved",
    billing_status: "paid",
    placement_key: "sidebar_widget",
    priority,
    starts_at: "2026-01-01T00:00:00.000Z",
    ends_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function target(id: string, campaignId: string, locationId = "loc-1"): Row {
  return { id, campaign_id: campaignId, location_id: locationId, target_scope: "city" };
}

describe("AdRepositorySupabase — segmentação fail-closed (onda 298A)", () => {
  beforeEach(() => {
    db.state.campaigns = [];
    db.state.targets = [];
    db.state.errorFor = null;
    db.state.nullDataFor = null;
  });

  it("findGenericCampaigns: erro ao ler targets propaga, campanha segmentada não vira genérica", async () => {
    db.state.campaigns = [campaign("segmentada", 10), campaign("generica", 1)];
    db.state.targets = [target("t1", "segmentada")];
    db.state.errorFor = "ad_targets";

    const repository = new AdRepositorySupabase();
    await expect(repository.findGenericCampaigns("sidebar_widget")).rejects.toThrow(
      "falha em ad_targets",
    );
  });

  it("findGenericCampaigns: targets null sem erro é desconhecido, não 'sem segmentação'", async () => {
    db.state.campaigns = [campaign("segmentada", 10)];
    db.state.targets = [target("t1", "segmentada")];
    db.state.nullDataFor = "ad_targets";

    const repository = new AdRepositorySupabase();
    await expect(repository.findGenericCampaigns("sidebar_widget")).rejects.toThrow();
  });

  it("findGenericCampaigns: além do teto de 1000, segmentada continua fora das genéricas", async () => {
    const fillers = Array.from({ length: 1000 }, (_, i) =>
      campaign(`filler-${String(i).padStart(4, "0")}`, 5),
    );
    db.state.campaigns = [campaign("segmentada", 10), ...fillers, campaign("generica", 1)];
    // O target da segmentada é a 1002ª linha: fora do teto de uma consulta única.
    db.state.targets = [
      ...fillers.map((row, i) => target(`t-filler-${String(i).padStart(4, "0")}`, row.id as string)),
      target("t-segmentada", "segmentada"),
    ];

    const repository = new AdRepositorySupabase();
    const result = await repository.findGenericCampaigns("sidebar_widget");
    expect(result.map((row) => row.id)).toEqual(["generica"]);
  });

  it("findGenericCampaigns: genérica genuína é entregue e segmentada é excluída", async () => {
    db.state.campaigns = [campaign("segmentada", 10), campaign("generica", 1)];
    db.state.targets = [target("t1", "segmentada")];

    const repository = new AdRepositorySupabase();
    const result = await repository.findGenericCampaigns("sidebar_widget");
    expect(result.map((row) => row.id)).toEqual(["generica"]);
  });

  it("findById: erro ao ler targets propaga em vez de devolver targets vazios", async () => {
    db.state.campaigns = [campaign("segmentada", 10)];
    db.state.targets = [target("t1", "segmentada")];
    db.state.errorFor = "ad_targets";

    const repository = new AdRepositorySupabase();
    await expect(repository.findById("segmentada")).rejects.toThrow("falha em ad_targets");
  });

  it("findActiveCampaignsByLocationIds: targets null sem erro não vira 'nenhuma campanha'", async () => {
    db.state.campaigns = [campaign("segmentada", 10)];
    db.state.targets = [target("t1", "segmentada")];
    db.state.nullDataFor = "ad_targets";

    const repository = new AdRepositorySupabase();
    await expect(
      repository.findActiveCampaignsByLocationIds("sidebar_widget", ["loc-1"]),
    ).rejects.toThrow();
  });

  it("findActiveCampaignsByLocationIds: campanhas null sem erro não vira lista vazia", async () => {
    db.state.campaigns = [campaign("segmentada", 10)];
    db.state.targets = [target("t1", "segmentada")];
    db.state.nullDataFor = "ad_campaigns";

    const repository = new AdRepositorySupabase();
    await expect(
      repository.findActiveCampaignsByLocationIds("sidebar_widget", ["loc-1"]),
    ).rejects.toThrow();
  });
});
