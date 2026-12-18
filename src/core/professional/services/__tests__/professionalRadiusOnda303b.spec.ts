import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 303B (Busca) — ProfessionalFilters já declarava
// latitude/longitude/radius_km, mas getProfessionals ignorava os três:
// quem pedia raio recebia a listagem inteira como se filtrada. O corte
// também era fixo em 20 antes de qualquer filtro espacial, então o
// profissional dentro do raio além dos 20 primeiros por rating sumia.

const db = vi.hoisted(() => {
  const calls: Array<[string, ...unknown[]]> = [];
  const state: {
    result: { data: unknown[] | null; error: { message: string } | null };
  } = { result: { data: [], error: null } };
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

import { getProfessionals } from "../professional.queries";

function row(id: string, latitude: number | null, longitude: number | null) {
  return {
    id,
    profile_id: `profile-${id}`,
    professional_name: `Prof ${id}`,
    service_category: "eletricista",
    description: "",
    rating: 5,
    address: { latitude, longitude },
    metadata: {},
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

beforeEach(() => {
  db.calls.length = 0;
  db.from.mockClear();
  db.state.result = { data: [], error: null };
});

describe("getProfessionals honra radius_km/limit (onda 303B)", () => {
  it("filtra pelo raio, exclui sem coordenadas e pede o pool ampliado", async () => {
    db.state.result = {
      data: [
        row("perto", -12.968, -38.5),
        row("longe", -12.9, -38.5),
        row("sem-coord", null, null),
      ],
      error: null,
    };

    const found = await getProfessionals({
      category: "eletricista",
      latitude: -12.97,
      longitude: -38.5,
      radius_km: 2,
      limit: 100,
    });

    expect(found.map((professional) => professional.id)).toEqual(["perto"]);
    expect(db.calls).toContainEqual(["range", 0, 99]);
  });

  it("radius_km sem coordenadas válidas falha, nunca lista sem filtro", async () => {
    await expect(getProfessionals({ radius_km: 2 })).rejects.toThrow();
    expect(db.from).not.toHaveBeenCalled();
  });

  it("sem raio/limit mantém o corte padrão de 20 sem filtrar distância", async () => {
    db.state.result = {
      data: [row("longe", -12.9, -38.5), row("sem-coord", null, null)],
      error: null,
    };

    const found = await getProfessionals({ category: "eletricista" });

    expect(found).toHaveLength(2);
    expect(db.calls).toContainEqual(["range", 0, 19]);
  });
});
