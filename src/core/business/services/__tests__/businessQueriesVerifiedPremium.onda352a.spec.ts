import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: vi.fn(),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn() },
}));
vi.mock("@/core/contact", () => ({
  EntityContactService: {},
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import {
  getBusinessesByIds,
  getSimilarBusinesses,
} from "../business.queries";

function createQuery(result: { data: unknown; error: Error | null }) {
  const query = {
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    limit: vi.fn(),
    single: vi.fn(async () => result),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  for (const key of ["select", "in", "eq", "neq", "limit"] as const) {
    query[key].mockReturnValue(query);
  }
  return query;
}

const OUT_OF_CONTRACT = ["false", "0", "true", 1, {}] as const;

describe("onda352a — selo/premium só com true provado (business.queries)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getBusinessesByIds: fora do contrato não concede verified/is_premium", async () => {
    const rows = [
      ...OUT_OF_CONTRACT.map((value, index) => ({
        profile_id: `id-${index}`,
        business_name: "Empresa",
        is_verified: value,
        is_premium: value,
      })),
      {
        profile_id: "provada",
        business_name: "Empresa",
        is_verified: true,
        is_premium: true,
      },
      {
        profile_id: "negada",
        business_name: "Empresa",
        is_verified: false,
        is_premium: null,
      },
      { profile_id: "ausente", business_name: "Empresa" },
    ];
    mocks.from.mockReturnValue(createQuery({ data: rows, error: null }));

    const result = await getBusinessesByIds(rows.map((row) => row.profile_id));

    for (const business of result.slice(0, OUT_OF_CONTRACT.length)) {
      expect(business.verified).toBe(false);
      expect(business.is_premium).toBe(false);
    }
    expect(result.at(-3)).toMatchObject({ verified: true, is_premium: true });
    expect(result.at(-2)).toMatchObject({ verified: false, is_premium: false });
    expect(result.at(-1)).toMatchObject({ verified: false, is_premium: false });
  });

  it("getSimilarBusinesses: fora do contrato não concede is_verified/is_premium", async () => {
    const rows = [
      ...OUT_OF_CONTRACT.map((value, index) => ({
        profile_id: `id-${index}`,
        business_name: "Empresa",
        is_verified: value,
        is_premium: value,
      })),
      {
        profile_id: "provada",
        business_name: "Empresa",
        is_verified: true,
        is_premium: true,
      },
      { profile_id: "ausente", business_name: "Empresa" },
    ];
    mocks.from.mockReturnValue(createQuery({ data: rows, error: null }));

    const result = await getSimilarBusinesses("perfil-1", "mercado");

    for (const business of result.slice(0, OUT_OF_CONTRACT.length)) {
      expect(business.is_verified).toBe(false);
      expect(business.is_premium).toBe(false);
    }
    expect(result.at(-2)).toMatchObject({ is_verified: true, is_premium: true });
    expect(result.at(-1)).toMatchObject({ is_verified: false, is_premium: false });
  });

});
