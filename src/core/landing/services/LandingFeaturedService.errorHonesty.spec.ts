import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 287B — overview da comunidade, previas de modulos + stats:
// falha de leitura propaga (erro != vazio/zero), nunca vira [] nem 0.

const db = vi.hoisted(() => ({
  payloads: [] as Array<{
    data: unknown[] | null;
    count?: number | null;
    error: { message: string } | null;
  }>,
  fromCalls: 0,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      db.fromCalls += 1;
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "not", "order", "limit", "in"]) {
        query[method] = () => query;
      }
      query.then = (
        resolve: (value: (typeof db.payloads)[number]) => void,
      ) => resolve(db.payloads.shift() ?? { data: [], error: null });
      return query;
    },
  },
}));

vi.mock("@/app/config/launchScope", () => ({
  isLaunchSurfaceEnabled: (surface: string) => surface !== "education",
}));

vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));

const listActiveByCommunity = vi.hoisted(() => vi.fn());
vi.mock(
  "@/core/community-experience/services/CommunityEntityLinkService",
  () => ({
    CommunityEntityLinkService: {
      listActiveByCommunity: (...args: unknown[]) =>
        listActiveByCommunity(...args),
    },
  }),
);

const getGastronomyBusinesses = vi.hoisted(() => vi.fn());
vi.mock("@/core/business/services/gastronomy.queries", () => ({
  getGastronomyBusinesses: (...args: unknown[]) =>
    getGastronomyBusinesses(...args),
  getGastronomyBusinessesByIds: vi.fn(),
}));

import { LandingFeaturedService } from "./LandingFeaturedService";

const filter = { scope: "location", location_id: "location-pituba" } as const;

describe("LandingFeaturedService — erro nao vira vazio/zero", () => {
  beforeEach(() => {
    db.payloads = [];
    db.fromCalls = 0;
    listActiveByCommunity.mockReset();
    getGastronomyBusinesses.mockReset();
  });

  it("empresas: erro de leitura rejeita, nao devolve []", async () => {
    db.payloads = [{ data: null, error: { message: "boom" } }];
    await expect(
      LandingFeaturedService.getFeaturedBusinesses(filter as never, 4),
    ).rejects.toThrow("boom");
  });

  it("empresas: vazio legitimo continua []", async () => {
    db.payloads = [{ data: [], error: null }];
    await expect(
      LandingFeaturedService.getFeaturedBusinesses(filter as never, 4),
    ).resolves.toEqual([]);
  });

  it("vinculos da comunidade falhando nao caem no fallback territorial", async () => {
    listActiveByCommunity.mockRejectedValue(new Error("links down"));
    await expect(
      LandingFeaturedService.getCommunityFeaturedBusinesses(
        "community-1",
        filter as never,
        4,
      ),
    ).rejects.toThrow("links down");
    expect(db.fromCalls).toBe(0);
  });

  it("gastronomia: rejeicao da fonte propaga", async () => {
    getGastronomyBusinesses.mockRejectedValue(new Error("gastro down"));
    await expect(
      LandingFeaturedService.getFeaturedGastronomyBusinesses(
        filter as never,
        4,
      ),
    ).rejects.toThrow("gastro down");
  });

  it("stats: contagem com erro rejeita, nao afirma 0", async () => {
    db.payloads = [
      { data: null, count: null, error: { message: "count boom" } },
      { data: null, count: 2, error: null },
      { data: null, count: 3, error: null },
    ];
    await expect(
      LandingFeaturedService.getTerritoryStats(filter as never),
    ).rejects.toThrow("count boom");
  });

  it("stats: sucesso devolve as contagens reais", async () => {
    db.payloads = [
      { data: null, count: 5, error: null },
      { data: null, count: 2, error: null },
      { data: null, count: 3, error: null },
    ];
    await expect(
      LandingFeaturedService.getTerritoryStats(filter as never),
    ).resolves.toEqual({
      businesses: 5,
      services: 2,
      classifieds: 3,
      schools: null,
    });
  });
});
