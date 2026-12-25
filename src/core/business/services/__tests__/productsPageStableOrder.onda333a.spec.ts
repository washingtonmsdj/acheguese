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
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import { getProductsPage } from "../business.queries";

type Result = { data: unknown[] | null; error: Error | null };

function createQuery(result: Result) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    then: (
      resolve: (value: Result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  for (const key of ["select", "eq", "order", "range"] as const) {
    query[key].mockReturnValue(query);
  }
  return query;
}

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";

describe("catálogo público — ordem total da paginação (onda333a)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("desempata por id após destaque/categoria/nome, antes do range", async () => {
    const query = createQuery({ data: [], error: null });
    mocks.from.mockReturnValue(query);

    await getProductsPage(BUSINESS_ID, 0, 20);

    // Sem chave única final, itens empatados em destaque+categoria+nome
    // podem repetir ou sumir entre páginas (ordem indefinida no Postgres).
    expect(query.order.mock.calls).toEqual([
      ["destaque", { ascending: false }],
      ["categoria", { ascending: true }],
      ["nome", { ascending: true }],
      ["id", { ascending: true }],
    ]);
    expect(query.range).toHaveBeenCalledWith(0, 19);
  });

  it("página seguinte usa a mesma ordem total e o range deslocado", async () => {
    const query = createQuery({ data: [], error: null });
    mocks.from.mockReturnValue(query);

    await getProductsPage(BUSINESS_ID, 1, 20);

    expect(query.order).toHaveBeenLastCalledWith("id", { ascending: true });
    expect(query.range).toHaveBeenCalledWith(20, 39);
  });
});
