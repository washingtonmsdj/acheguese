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

import { getServices } from "../business.queries";

type Row = {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  price: number | null;
  duration: number | null;
  is_active: boolean;
  created_at: string;
};

function row(i: number): Row {
  return {
    id: `svc-${String(i).padStart(4, "0")}`,
    business_id: "11111111-1111-4111-8111-111111111111",
    name: `Serviço ${i}`,
    description: null,
    price: 10,
    duration: 30,
    is_active: true,
    created_at: "2026-12-18T00:00:00Z",
  };
}

/** Query builder que fatia `all` pela faixa pedida, como o PostgREST. */
function createQuery(
  all: Row[],
  opts: { failOnRangeCall?: number } = {},
) {
  let from = 0;
  let to = Number.MAX_SAFE_INTEGER;
  let rangeCalls = 0;
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    range: vi.fn((f: number, t: number) => {
      rangeCalls += 1;
      from = f;
      to = t;
      return query;
    }),
    then: (
      resolve: (value: { data: Row[] | null; error: Error | null }) => unknown,
      reject?: (error: unknown) => unknown,
    ) => {
      const result =
        opts.failOnRangeCall === rangeCalls
          ? { data: null, error: new Error("PostgREST unavailable") }
          : { data: all.slice(from, to + 1), error: null };
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.order.mockReturnValue(query);
  return query;
}

describe("getServices — leitura pública honesta (onda293a)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("propaga erro em vez de devolver [] (erro ≠ vazio)", async () => {
    mocks.from.mockReturnValue(createQuery([], { failOnRangeCall: 1 }));
    await expect(getServices("11111111-1111-4111-8111-111111111111")).rejects.toThrow(
      "PostgREST unavailable",
    );
  });

  it("vazio genuíno continua []", async () => {
    mocks.from.mockReturnValue(createQuery([]));
    await expect(getServices("11111111-1111-4111-8111-111111111111")).resolves.toEqual([]);
  });

  it("filtra is_active no servidor e ordena com desempate total", async () => {
    const query = createQuery([row(1)]);
    mocks.from.mockReturnValue(query);
    await getServices("11111111-1111-4111-8111-111111111111");
    expect(mocks.from).toHaveBeenCalledWith("business_services");
    expect(query.eq).toHaveBeenCalledWith("business_id", "11111111-1111-4111-8111-111111111111");
    expect(query.eq).toHaveBeenCalledWith("is_active", true);
    expect(query.order).toHaveBeenCalledWith("name", { ascending: true });
    expect(query.order).toHaveBeenLastCalledWith("id", { ascending: true });
  });

  it("lê exaustivamente em faixas sem truncar em 1000", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => row(i));
    const queries: ReturnType<typeof createQuery>[] = [];
    mocks.from.mockImplementation(() => {
      const q = createQuery(all);
      queries.push(q);
      return q;
    });
    const result = await getServices("11111111-1111-4111-8111-111111111111");
    expect(result).toHaveLength(1001);
    expect(queries.map((q) => q.range.mock.calls[0])).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
  });

  it("erro numa faixa posterior propaga, nunca parcial como completo", async () => {
    const all = Array.from({ length: 600 }, (_, i) => row(i));
    let call = 0;
    mocks.from.mockImplementation(() => {
      call += 1;
      return createQuery(all, call === 2 ? { failOnRangeCall: 1 } : {});
    });
    await expect(getServices("11111111-1111-4111-8111-111111111111")).rejects.toThrow(
      "PostgREST unavailable",
    );
  });

  it("ID inválido rejeita sem consultar", async () => {
    await expect(getServices("")).rejects.toThrow("ID de empresa inválido");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
