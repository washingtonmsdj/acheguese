import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 299B (Busca) — busca de profissionais só casava o nome:
// getProfessionals/getProfessionalsList faziam ilike apenas em
// professional_name. O placeholder da landing é "Buscar eletricista,
// encanador..." e a busca IA manda search=category="eletricista", mas
// profissional "João Silva" (categoria eletricista, descrição com
// "vazamento") nunca casava — vazio falso. searchProfessionals já
// buscava nome+descrição+categoria; as três vias agora compartilham o
// mesmo filtro (SSOT), com variante sem acento. Termo presente mas sem
// caractere pesquisável ("%%%") falha fechado em vez de listar todos.

const db = vi.hoisted(() => {
  const calls: Array<[string, ...unknown[]]> = [];
  const state: {
    result: {
      data: unknown[] | null;
      error: { message: string } | null;
      count?: number | null;
    };
  } = { result: { data: [], error: null, count: 0 } };
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select",
    "eq",
    "in",
    "ilike",
    "or",
    "gte",
    "lte",
    "neq",
    "order",
    "range",
    "limit",
  ]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: typeof state.result) => void) =>
    resolve(state.result);
  return {
    calls,
    state,
    from: vi.fn((table: string) => {
      calls.push(["from", table]);
      return builder;
    }),
  };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));
vi.mock("@/core/reviews", () => ({ ReviewsService: {} }));
vi.mock("@/core/public-identity", () => ({ PublicIdentityService: {} }));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));

import {
  getProfessionals,
  getProfessionalsList,
  searchProfessionals,
} from "../professional.queries";

function orFilters(): string[] {
  return db.calls
    .filter(([method]) => method === "or")
    .map(([, filter]) => String(filter));
}

beforeEach(() => {
  db.calls.length = 0;
  db.from.mockClear();
  db.state.result = { data: [], error: null, count: 0 };
});

describe("busca de profissionais por nome/descrição/categoria (onda 299B)", () => {
  it("getProfessionals casa categoria e descrição, não só o nome", async () => {
    await getProfessionals({ search: "eletricista", category: "eletricista" });

    const [filter] = orFilters();
    expect(filter).toContain("professional_name.ilike.%eletricista%");
    expect(filter).toContain("description.ilike.%eletricista%");
    expect(filter).toContain("service_category.ilike.%eletricista%");
    expect(
      db.calls.some(
        ([method, column]) => method === "ilike" && column === "professional_name",
      ),
    ).toBe(false);
    // Filtro de categoria declarado continua aplicado.
    expect(db.calls).toContainEqual(["eq", "service_category", "eletricista"]);
  });

  it("getProfessionalsList casa termo de descrição (ex.: vazamento)", async () => {
    await getProfessionalsList({ search: "vazamento", category: "encanador" });

    const [filter] = orFilters();
    expect(filter).toContain("description.ilike.%vazamento%");
    expect(filter).toContain("service_category.ilike.%vazamento%");
  });

  it("searchProfessionals usa o mesmo filtro, com variante sem acento", async () => {
    await searchProfessionals("eletricista");

    const [filter] = orFilters();
    expect(filter).toContain("professional_name.ilike.%eletricista%");
    expect(filter).toContain("description.ilike.%eletricista%");
    expect(filter).toContain("service_category.ilike.%eletricista%");
    // Variante acento-insensível do helper SSOT (eletricista -> _l_tr___st_).
    expect(filter).toContain("service_category.ilike.%_l_tr___st_%");
  });

  it("sem termo, lista sem filtro de texto (comportamento atual)", async () => {
    await getProfessionals({});
    await getProfessionalsList({});
    expect(orFilters()).toEqual([]);
  });

  it("termo sem caractere pesquisável falha fechado, sem listar todos", async () => {
    await expect(getProfessionals({ search: "%%%" })).resolves.toEqual([]);
    await expect(getProfessionalsList({ search: "%%%" })).resolves.toEqual({
      professionals: [],
      nextPage: undefined,
    });
    await expect(searchProfessionals("%%%")).resolves.toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });
});
