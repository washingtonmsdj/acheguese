import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 296B — "Mais vagas desta empresa" nao pode listar a vaga aberta.
 * getVagasByEmpresa nao excluía a vaga do detalhe: ela ocupava o topo
 * da lista (clique nela mesma) e roubava uma das 3 vagas exibidas.
 * A exclusao vai na consulta (neq antes do limit), nao num filtro
 * posterior que devolveria menos que o limite pedido.
 */

type Call = [string, ...unknown[]];

const state = vi.hoisted(() => ({
  calls: [] as Call[],
  result: { data: [] as unknown[], error: null as { message: string } | null },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      state.calls.push(["from", table]);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "neq", "order", "limit"]) {
        builder[method] = (...args: unknown[]) => {
          state.calls.push([method, ...args]);
          return builder;
        };
      }
      builder.then = (
        onFulfilled: (value: typeof state.result) => unknown,
      ) => Promise.resolve(state.result).then(onFulfilled);
      return builder;
    },
  },
}));

vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: { track: vi.fn(async () => undefined) },
}));

vi.mock("@/core/engagement/services/ProfileSavedEntityService", () => ({
  ProfileSavedEntityService: {},
}));

import { VagasService } from "../VagasService";

const row = (id: string) => ({
  id,
  slug: `vaga-${id}`,
  titulo: `Vaga ${id}`,
  descricao: "d",
  status: "published",
});

describe("getVagasByEmpresa — exclui a vaga aberta (onda 296B)", () => {
  beforeEach(() => {
    state.calls = [];
    state.result = { data: [row("2"), row("3")], error: null };
  });

  it("com excludeVagaId, consulta aplica neq(id) antes do limit", async () => {
    const vagas = await VagasService.getVagasByEmpresa("empresa-1", 3, "1");

    expect(vagas.map((vaga) => vaga.id)).toEqual(["2", "3"]);
    expect(state.calls).toContainEqual(["eq", "empresa_id", "empresa-1"]);
    expect(state.calls).toContainEqual(["neq", "id", "1"]);
    const neqIndex = state.calls.findIndex(([method]) => method === "neq");
    const limitIndex = state.calls.findIndex(([method]) => method === "limit");
    expect(neqIndex).toBeGreaterThan(-1);
    expect(neqIndex).toBeLessThan(limitIndex);
    expect(state.calls[limitIndex]).toEqual(["limit", 3]);
  });

  it("sem excludeVagaId, nao inventa exclusao", async () => {
    await VagasService.getVagasByEmpresa("empresa-1", 3);

    expect(state.calls.some(([method]) => method === "neq")).toBe(false);
  });

  it("empresa sem outras vagas devolve lista vazia honesta", async () => {
    state.result = { data: [], error: null };

    await expect(
      VagasService.getVagasByEmpresa("empresa-1", 3, "1"),
    ).resolves.toEqual([]);
  });
});
