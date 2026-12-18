import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({ applyTerritoryFilter: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn() },
}));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import { getBusinessesByIds } from "../business.queries";

function queryReturning(result: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn(),
    in: vi.fn(),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  query.select.mockReturnValue(query);
  query.in.mockReturnValue(query);
  return query;
}

const baseRow = {
  profile_id: "biz-1",
  business_name: "Padaria Central",
  category: "Alimentação",
  slug: "padaria-central",
  description: "Pães",
  rating: 4.5,
  is_premium: true,
  is_verified: true,
  metadata: { neighborhood: "Centro", city: "Salvador", logo_url: "https://x/logo.png" },
  location: { geographic_path: "brasil/bahia/salvador" },
};

describe("onda352a getBusinessesByIds: fato só provado", () => {
  beforeEach(() => vi.clearAllMocks());

  it("linha válida atravessa intacta", async () => {
    mocks.from.mockReturnValue(queryReturning({ data: [baseRow], error: null }));
    await expect(getBusinessesByIds(["biz-1"])).resolves.toEqual([
      {
        id: "biz-1",
        name: "Padaria Central",
        category: "Alimentação",
        slug: "padaria-central",
        neighborhood: "Centro",
        city: "Salvador",
        logo: "https://x/logo.png",
        rating: 4.5,
        verified: true,
        is_premium: true,
        geographic_path: "brasil/bahia/salvador",
        description: "Pães",
      },
    ]);
  });

  it.each(["false", "0", 1, {}])(
    "selo/premium fora do contrato (%s) não vira true",
    async (flag) => {
      mocks.from.mockReturnValue(
        queryReturning({
          data: [{ ...baseRow, is_verified: flag, is_premium: flag }],
          error: null,
        }),
      );
      const [row] = await getBusinessesByIds(["biz-1"]);
      expect(row.verified).toBe(false);
      expect(row.is_premium).toBe(false);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 5.5, "4.5"])(
    "rating sem prova (%s) vira 0 = sem avaliações, nunca reputação crua",
    async (rating) => {
      mocks.from.mockReturnValue(
        queryReturning({ data: [{ ...baseRow, rating }], error: null }),
      );
      const [row] = await getBusinessesByIds(["biz-1"]);
      expect(row.rating).toBe(0);
    },
  );

  it("payload nulo sem erro é falha, não lista vazia provada", async () => {
    mocks.from.mockReturnValue(queryReturning({ data: null, error: null }));
    await expect(getBusinessesByIds(["biz-1"])).rejects.toThrow();
  });

  it("vazio provado continua vazio; erro propaga", async () => {
    mocks.from.mockReturnValue(queryReturning({ data: [], error: null }));
    await expect(getBusinessesByIds(["biz-1"])).resolves.toEqual([]);
    const outage = new Error("PostgREST unavailable");
    mocks.from.mockReturnValue(queryReturning({ data: null, error: outage }));
    await expect(getBusinessesByIds(["biz-1"])).rejects.toBe(outage);
  });

  it("linha sem identidade provada não fabrica empresa de id/nome vazios", async () => {
    mocks.from.mockReturnValue(
      queryReturning({
        data: [
          { ...baseRow, profile_id: "  " },
          { ...baseRow, profile_id: "biz-2", business_name: "" },
          baseRow,
        ],
        error: null,
      }),
    );
    const rows = await getBusinessesByIds(["biz-1", "biz-2"]);
    expect(rows.map((row) => row.id)).toEqual(["biz-1"]);
  });

  it("texto fora do contrato não atravessa tipado como string", async () => {
    mocks.from.mockReturnValue(
      queryReturning({
        data: [
          {
            ...baseRow,
            slug: 42,
            description: { texto: "x" },
            metadata: { neighborhood: 7, city: null, logo_url: false },
            location: { geographic_path: 9 },
          },
        ],
        error: null,
      }),
    );
    const [row] = await getBusinessesByIds(["biz-1"]);
    expect(row.slug).toBeUndefined();
    expect(row.description).toBeUndefined();
    expect(row.neighborhood).toBeUndefined();
    expect(row.city).toBeUndefined();
    expect(row.logo).toBeUndefined();
    expect(row.geographic_path).toBeNull();
  });
});
