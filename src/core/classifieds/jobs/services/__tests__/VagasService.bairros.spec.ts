import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * getBairrosComVagas delega a resolucao territorial de `locations` ao
 * owner core/location (SSOT), pagina a varredura de `vagas` completa
 * (sem truncar >1000) e erro de leitura lanca (erro != sem bairros).
 */
const repo = { findByIds: vi.fn() };
const supabaseFrom = vi.fn();
const payloads: Array<{ data: unknown; error: unknown }> = [];
const calls: Array<[string, ...unknown[]]> = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "range"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  }
  chain.then = (
    onfulfilled: (value: { data: unknown; error: unknown }) => unknown,
  ) =>
    Promise.resolve(payloads.shift() ?? { data: [], error: null }).then(
      onfulfilled,
    );
  return chain;
}

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: {},
}));
vi.mock("@/core/engagement/services/ProfileSavedEntityService", () => ({
  ProfileSavedEntityService: {},
}));

import { VagasService } from "../VagasService";

const vaga = (id: string, location_id: string | null) => ({ id, location_id });

beforeEach(() => {
  vi.clearAllMocks();
  payloads.length = 0;
  calls.length = 0;
  supabaseFrom.mockImplementation(() => builder());
});

describe("getBairrosComVagas delega locations ao owner (SSOT)", () => {
  it("resolve bairros via findByIds, filtra district e ordena count/nome/id", async () => {
    payloads.push({
      data: [
        vaga("v1", "bairro-b"),
        vaga("v2", "bairro-a"),
        vaga("v3", "bairro-b"),
        vaga("v4", "cidade"),
        vaga("v5", null),
        vaga("v6", "bairro-a"),
      ],
      error: null,
    });
    repo.findByIds.mockResolvedValue([
      { id: "bairro-a", name: "Alfa", type: "district" },
      { id: "bairro-b", name: "Beta", type: "district" },
      { id: "cidade", name: "Cidade", type: "city" },
    ]);

    const result = await VagasService.getBairrosComVagas("cidade", [
      "cidade",
      "bairro-a",
      "bairro-b",
    ]);

    expect(supabaseFrom).toHaveBeenCalledWith("vagas");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
    expect(calls).toContainEqual(["select", "id, location_id"]);
    expect(calls).toContainEqual(["order", "id", { ascending: true }]);
    expect(calls).toContainEqual(["range", 0, 999]);
    expect(repo.findByIds).toHaveBeenCalledWith([
      "bairro-b",
      "bairro-a",
      "cidade",
    ]);
    // Empate de count (2x2) desempata por nome, nao pela ordem do banco.
    expect(result).toEqual([
      { id: "bairro-a", nome: "Alfa", count: 2 },
      { id: "bairro-b", nome: "Beta", count: 2 },
    ]);
  });

  it("pagina a varredura de vagas sem truncar acima de 1000", async () => {
    payloads.push(
      {
        data: Array.from({ length: 1000 }, (_, i) =>
          vaga(`v${i}`, "bairro-a"),
        ),
        error: null,
      },
      { data: [vaga("v1000", "bairro-b")], error: null },
    );
    repo.findByIds.mockResolvedValue([
      { id: "bairro-a", name: "Alfa", type: "district" },
      { id: "bairro-b", name: "Beta", type: "district" },
    ]);

    const result = await VagasService.getBairrosComVagas("cidade");

    expect(calls.filter((c) => c[0] === "range")).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
    ]);
    expect(result).toEqual([
      { id: "bairro-a", nome: "Alfa", count: 1000 },
      { id: "bairro-b", nome: "Beta", count: 1 },
    ]);
  });

  it("territorio grande vai em lotes de 200 locationIds", async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `loc-${i}`);
    payloads.push(
      { data: [vaga("v1", "loc-0")], error: null },
      { data: [], error: null },
    );
    repo.findByIds.mockResolvedValue([
      { id: "loc-0", name: "Alfa", type: "district" },
    ]);

    await VagasService.getBairrosComVagas("cidade", ids);

    const inCalls = calls.filter((c) => c[0] === "in");
    expect(inCalls).toHaveLength(1);
    expect((inCalls[0][2] as string[]).length).toBe(200);
    // Lote final de 1 id usa eq (applyLocationIds), nao in de um so.
    expect(calls).toContainEqual(["eq", "location_id", "loc-200"]);
  });

  it("vazio real retorna [] sem consultar o repositorio", async () => {
    payloads.push({ data: [], error: null });

    await expect(VagasService.getBairrosComVagas("cidade")).resolves.toEqual(
      [],
    );
    expect(repo.findByIds).not.toHaveBeenCalled();
    await expect(VagasService.getBairrosComVagas("")).resolves.toEqual([]);
  });

  it("erro na varredura de vagas lanca (erro != sem bairros)", async () => {
    payloads.push({
      data: null,
      error: { code: "57014", message: "statement timeout" },
    });

    await expect(VagasService.getBairrosComVagas("cidade")).rejects.toThrow(
      "statement timeout",
    );
    expect(repo.findByIds).not.toHaveBeenCalled();
  });

  it("erro ao resolver bairros no owner lanca (erro != [])", async () => {
    payloads.push({ data: [vaga("v1", "bairro-a")], error: null });
    repo.findByIds.mockRejectedValue(new Error("42501"));

    await expect(VagasService.getBairrosComVagas("cidade")).rejects.toThrow(
      "42501",
    );
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });
});
