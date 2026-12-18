import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 310B (Busca) — autocomplete de menções, lado empresas:
// searchBusinessesByName montava ilike cru (sanitizeForILike), sensível a
// acento: "farmacia" não achava "Farmácia Central" (vazio falso), enquanto
// o lado profissionais do mesmo autocomplete já usa o SSOT acento-
// insensível (299B) e o bucket businesses também (305B). Erro≠vazio já é
// da 289B e não é duplicado aqui.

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
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import { searchBusinessesByName } from "../business.queries";

function createQuery() {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    ilike: vi.fn(),
    limit: vi.fn(),
    then: (
      resolve: (value: { data: unknown[]; error: null }) => unknown,
      reject?: (error: unknown) => unknown,
    ) =>
      Promise.resolve({
        data: [
          { profile_id: "b1", business_name: "Farmácia Central", category: "farmácia" },
        ],
        error: null,
      }).then(resolve, reject),
  };
  for (const key of ["select", "eq", "ilike", "limit"] as const) {
    query[key].mockReturnValue(query);
  }
  return query;
}

describe("searchBusinessesByName acento (onda 310B)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("termo sem acento casa nome acentuado via variante SSOT", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    const results = await searchBusinessesByName("farmacia");

    expect(query.ilike).toHaveBeenCalledWith("business_name", "%f_rm____%");
    expect(results).toEqual([
      { id: "b1", name: "Farmácia Central", category: "farmácia" },
    ]);
  });

  it("termo com acento também casa forma sem acento", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await searchBusinessesByName("farmácia");

    expect(query.ilike).toHaveBeenCalledWith("business_name", "%f_rm____%");
  });

  it("termo impesquisável falha fechado sem consultar", async () => {
    await expect(searchBusinessesByName("%%%")).resolves.toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("termo curto segue vazio sem consultar", async () => {
    await expect(searchBusinessesByName("f")).resolves.toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
