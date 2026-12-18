import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  profileBusinessIds: [] as string[],
  activeProfileBusinessIds: [] as string[],
  businessRecords: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/integrations/supabase", () => {
  class Builder {
    private columns = "";
    private rangeFrom: number | null = null;
    private rangeTo: number | null = null;

    constructor(private table: string) {}

    select(columns = "") {
      this.columns = columns;
      return this;
    }
    eq() {
      return this;
    }
    in() {
      return this;
    }
    or() {
      return this;
    }
    order() {
      return this;
    }
    range(from: number, to: number) {
      this.rangeFrom = from;
      this.rangeTo = to;
      return this;
    }
    maybeSingle() {
      return Promise.resolve({ data: null, error: null });
    }
    then(
      resolve: (value: { data: unknown; error: null }) => void,
      reject?: (reason: unknown) => void,
    ) {
      let data: unknown;
      if (this.table === "gastronomy_profiles" && this.columns === "business_id") {
        data = mocks.profileBusinessIds.map((business_id) => ({ business_id }));
      } else if (this.table === "gastronomy_profiles") {
        data = mocks.activeProfileBusinessIds.map((business_id) => ({
          id: `gp-${business_id}`,
          business_id,
          status: "active",
        }));
      } else {
        data =
          this.rangeFrom === null
            ? mocks.businessRecords
            : mocks.businessRecords.slice(this.rangeFrom, (this.rangeTo ?? 0) + 1);
      }
      return Promise.resolve({ data, error: null }).then(resolve, reject);
    }
  }

  return { supabase: { from: (table: string) => new Builder(table) } };
});

vi.mock("../BusinessService", () => ({
  BusinessService: {
    toBusinessReadModel: (record: Record<string, unknown>) => ({ ...record }),
    getBusinessDataIdByProfileId: vi.fn(async () => null),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn(async () => []) },
}));

vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));

vi.mock("@/core/location/utils/resolveLocationDescendants", () => ({
  resolveLocationDescendants: vi.fn(async (filter: unknown) => filter),
}));

import { getGastronomyBusinessesList } from "../gastronomy.queries";

function record(id: string) {
  return { id, profile_id: `p-${id}`, business_name: `Loja ${id}`, rating: 4.5 };
}

describe("getGastronomyBusinessesList nextPage (onda 297A)", () => {
  beforeEach(() => {
    mocks.profileBusinessIds = ["b1", "b2", "b3"];
    mocks.activeProfileBusinessIds = ["b1", "b2", "b3"];
    mocks.businessRecords = [record("b1"), record("b2"), record("b3")];
  });

  it("pagina cheia com registro descartado no mapeamento nao encerra a lista", async () => {
    // b2 perdeu o perfil gastronomico ativo entre as leituras: a pagina
    // buscada veio cheia (2 registros), mas so 1 negocio e valido.
    mocks.activeProfileBusinessIds = ["b1", "b3"];

    const page = await getGastronomyBusinessesList({
      pageParam: 0,
      pageSize: 2,
      filters: {},
    });

    expect(page.businesses.map((b) => b.business_data_id)).toEqual(["b1"]);
    // b3 existe na pagina seguinte e precisa continuar alcancavel.
    expect(page.nextPage).toBe(1);
  });

  it("pagina parcial encerra a lista de verdade", async () => {
    mocks.profileBusinessIds = ["b1"];
    mocks.activeProfileBusinessIds = ["b1"];
    mocks.businessRecords = [record("b1")];

    const page = await getGastronomyBusinessesList({
      pageParam: 0,
      pageSize: 2,
      filters: {},
    });

    expect(page.businesses).toHaveLength(1);
    expect(page.nextPage).toBeNull();
  });

  it("pagina cheia toda valida avanca", async () => {
    const page = await getGastronomyBusinessesList({
      pageParam: 0,
      pageSize: 2,
      filters: {},
    });

    expect(page.businesses).toHaveLength(2);
    expect(page.nextPage).toBe(1);
  });
});
