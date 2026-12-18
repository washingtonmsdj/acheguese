import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Expansao territorial delega `locations` ao owner core/location (SSOT):
 * findById + findActiveChildren paginado, sem leitura direta da tabela;
 * erro de leitura lanca (erro != expansao parcial silenciosa).
 */
const repo = { findById: vi.fn(), findActiveChildren: vi.fn() };
const supabaseFrom = vi.fn();

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));

import { TouristPointQueryService } from "../TouristPointQueryService";

const loc = (id: string, type: string) => ({ id, type });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TouristPointQueryService.expandLocationIds (SSOT locations)", () => {
  it("cidade prefere bairros ativos do owner, sem ler locations direto nem buscar distritos", async () => {
    repo.findById.mockResolvedValue(loc("cidade", "city"));
    repo.findActiveChildren.mockResolvedValue([
      loc("bairro-a", "neighborhood"),
      loc("bairro-b", "neighborhood"),
    ]);

    await expect(
      TouristPointQueryService.expandLocationIds("cidade"),
    ).resolves.toEqual(["cidade", "bairro-a", "bairro-b"]);
    expect(repo.findById).toHaveBeenCalledWith("cidade");
    expect(repo.findActiveChildren).toHaveBeenCalledTimes(1);
    expect(repo.findActiveChildren).toHaveBeenCalledWith("cidade", "neighborhood");
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("cidade sem bairro ativo cai p/ distritos ativos; sem filhos retorna so a cidade", async () => {
    repo.findById.mockResolvedValue(loc("cidade", "city"));
    repo.findActiveChildren
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([loc("distrito-a", "district")]);

    await expect(
      TouristPointQueryService.expandLocationIds("cidade"),
    ).resolves.toEqual(["cidade", "distrito-a"]);
    expect(repo.findActiveChildren).toHaveBeenNthCalledWith(2, "cidade", "district");

    repo.findActiveChildren.mockReset().mockResolvedValue([]);
    await expect(
      TouristPointQueryService.expandLocationIds("cidade"),
    ).resolves.toEqual(["cidade"]);
  });

  it("ausente, identidade divergente e nao-cidade retornam [id] sem buscar filhos", async () => {
    repo.findById.mockResolvedValueOnce(null);
    await expect(TouristPointQueryService.expandLocationIds("x")).resolves.toEqual(["x"]);

    repo.findById.mockResolvedValueOnce(loc("outro", "city"));
    await expect(TouristPointQueryService.expandLocationIds("x")).resolves.toEqual(["x"]);

    repo.findById.mockResolvedValueOnce(loc("distrito", "district"));
    await expect(
      TouristPointQueryService.expandLocationIds("distrito"),
    ).resolves.toEqual(["distrito"]);

    expect(repo.findActiveChildren).not.toHaveBeenCalled();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro do owner lanca: findById, bairros (sem fallback p/ distritos) e distritos", async () => {
    repo.findById.mockRejectedValueOnce(new Error("57014"));
    await expect(TouristPointQueryService.expandLocationIds("cidade")).rejects.toThrow("57014");

    repo.findById.mockResolvedValue(loc("cidade", "city"));
    repo.findActiveChildren.mockRejectedValueOnce(new Error("57014"));
    await expect(TouristPointQueryService.expandLocationIds("cidade")).rejects.toThrow("57014");
    expect(repo.findActiveChildren).toHaveBeenCalledTimes(1);

    repo.findActiveChildren
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("42501"));
    await expect(TouristPointQueryService.expandLocationIds("cidade")).rejects.toThrow("42501");
  });

  it("getPublishedBySlug propaga erro de expansao (erro != null) sem consultar tourist_points", async () => {
    repo.findById.mockRejectedValue(new Error("57014"));

    await expect(
      TouristPointQueryService.getPublishedBySlug("cidade", "ponto"),
    ).rejects.toThrow("57014");
    expect(supabaseFrom).not.toHaveBeenCalled();
  });
});
