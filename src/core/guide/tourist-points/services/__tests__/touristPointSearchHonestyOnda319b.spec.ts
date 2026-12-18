import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 319B — busca textual de TouristPointService.list (pontos
// turísticos, via useTouristPoints). Irmão restante de 311B/318B: era
// caminho de busca pública fora do SSOT buildSafeOrILikeFilter.
// - Termo impesquisável ("%%%") sanitizava para "" e era IGNORADO:
//   todos os pontos voltavam como se tivessem casado.
// - Filtro era ilike de frase crua, sensível a acento: "sao francisco"
//   não achava "São Francisco" (vazio falso).

const db = vi.hoisted(() => {
  const state = {
    orCalls: [] as string[],
    result: { data: [{ id: "tp1" }] as unknown[], error: null as unknown },
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit", "range"]) {
    builder[method] = () => builder;
  }
  builder.or = (filter: string) => {
    state.orCalls.push(filter);
    return builder;
  };
  builder.then = (resolve: (value: typeof state.result) => void) =>
    resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: db.from },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/location/helpers/territorialResolver", () => ({
  resolveCityToLocationIds: vi.fn(async () => null),
  resolveNeighborhoodInCity: vi.fn(async () => null),
}));

import { TouristPointService } from "@/core/guide/tourist-points/services/TouristPointService";

beforeEach(() => {
  db.state.orCalls = [];
  db.state.result = { data: [{ id: "tp1" }], error: null };
  db.from.mockClear();
});

describe("TouristPointService.list busca honesta (onda 319B)", () => {
  it("termo impesquisável falha fechado: [] sem consultar, nunca lista tudo", async () => {
    await expect(
      TouristPointService.list({ search: "%%%" }),
    ).resolves.toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });

  it("busca válida usa o SSOT acento-insensível nos 4 campos", async () => {
    await TouristPointService.list({ search: "farol" });
    expect(db.state.orCalls).toEqual([
      "title.ilike.%farol%,title.ilike.%f_r_l%," +
        "name.ilike.%farol%,name.ilike.%f_r_l%," +
        "summary.ilike.%farol%,summary.ilike.%f_r_l%," +
        "description.ilike.%farol%,description.ilike.%f_r_l%",
    ]);
  });

  it("sem busca ou só espaços: listagem intacta, sem filtro de texto", async () => {
    await expect(TouristPointService.list()).resolves.toHaveLength(1);
    await expect(
      TouristPointService.list({ search: "   " }),
    ).resolves.toHaveLength(1);
    expect(db.state.orCalls).toEqual([]);
  });
});
