import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  descendants: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: mocks.descendants },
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

import { getBusinessesList } from "../business.queries";

function createQuery() {
  const query = {
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    then: (
      resolve: (value: { data: unknown[]; error: null }) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
  };
  for (const key of ["select", "in", "eq", "or", "order", "range"] as const) {
    query[key].mockReturnValue(query);
  }
  return query;
}

describe("getBusinessesList busca honesta (onda 305B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.descendants.mockResolvedValue([]);
  });

  it("termo sem acento casa nome/categoria/descricao acentuados via variante", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await getBusinessesList({ searchQuery: "farmacia" });

    expect(query.or).toHaveBeenCalledTimes(1);
    const filter = query.or.mock.calls[0][0] as string;
    // Termo exato + variante com _ nas letras acentuaveis (SSOT
    // buildSafeOrILikeFilter, mesmo padrao dos outros buckets).
    expect(filter).toContain("business_name.ilike.%farmacia%");
    expect(filter).toContain("business_name.ilike.%f_rm____%");
    expect(filter).toContain("category.ilike.%f_rm____%");
    expect(filter).toContain("description.ilike.%f_rm____%");
    expect(filter).toContain("metadata->>neighborhood.ilike.%f_rm____%");
  });

  it("termo impesquisavel falha fechado sem consultar (nunca lista tudo)", async () => {
    await expect(
      getBusinessesList({ searchQuery: "%%%" }),
    ).resolves.toEqual({ businesses: [], nextPage: undefined });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("sem termo mantem listagem sem filtro de texto", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await getBusinessesList({});

    expect(mocks.from).toHaveBeenCalledWith("public_business_search");
    expect(query.or).not.toHaveBeenCalled();
  });

  it("termo so de espacos e listagem, nao busca vazia", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await getBusinessesList({ searchQuery: "   " });

    expect(mocks.from).toHaveBeenCalledTimes(1);
    expect(query.or).not.toHaveBeenCalled();
  });
});
