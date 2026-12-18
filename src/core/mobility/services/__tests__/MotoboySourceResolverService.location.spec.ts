import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * getLocationSummaryById delega a leitura de `locations` ao owner
 * core/location (SSOT): nenhum acesso direto a tabela, location
 * ausente = null, erro de leitura lanca (erro != nao existe) e o
 * resumo continua saindo pela barreira fail-closed de
 * identidade/campos (onda43/44).
 */
const repo = { findById: vi.fn() };
const supabaseFrom = vi.fn();

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfileById: vi.fn() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { MotoboySourceResolverService } from "../MotoboySourceResolverService";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getLocationSummaryById delega locations ao owner (SSOT)", () => {
  it("resolve via findById e nao le a tabela direto", async () => {
    repo.findById.mockResolvedValue({
      id: "loc-1",
      name: "Pituba",
      full_name: "Pituba, Salvador - BA",
      metadata: { lat: -12.99, lng: -38.45 },
      parent_id: "city-1",
      type: "district",
      slug: "pituba",
      geographic_path: "/br/ba/salvador/pituba",
      status: "active",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });

    const summary =
      await MotoboySourceResolverService.getLocationSummaryById("loc-1");

    expect(repo.findById).toHaveBeenCalledWith("loc-1");
    expect(supabaseFrom).not.toHaveBeenCalled();
    // So os campos da projecao do resumo nascem; o resto do Location
    // do owner nao vaza p/ o contrato do pickup.
    expect(summary).toEqual({
      id: "loc-1",
      name: "Pituba",
      full_name: "Pituba, Salvador - BA",
      metadata: { lat: -12.99, lng: -38.45 },
    });
  });

  it("location ausente = null (vazio real)", async () => {
    repo.findById.mockResolvedValue(null);

    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-x"),
    ).resolves.toBeNull();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro de leitura do owner lanca, nao vira null", async () => {
    repo.findById.mockRejectedValue(
      Object.assign(new Error("canceling statement due to statement timeout"), {
        code: "57014",
      }),
    );

    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-1"),
    ).rejects.toThrow("statement timeout");
  });

  it("linha de outra location e recusada pela barreira de identidade", async () => {
    repo.findById.mockResolvedValue({
      id: "loc-outra",
      name: "Barra",
      full_name: "Barra, Salvador - BA",
      metadata: { lat: -13.0, lng: -38.53 },
    });

    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-1"),
    ).rejects.toThrow(/divergente/);
  });

  it("metadata suja vira null e metadata ausente normalizada ({}) passa", async () => {
    repo.findById.mockResolvedValueOnce({
      id: "loc-1",
      name: "Pituba",
      full_name: null,
      metadata: ["nao", "e", "objeto"],
    });
    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-1"),
    ).resolves.toEqual({
      id: "loc-1",
      name: "Pituba",
      full_name: null,
      metadata: null,
    });

    // O owner normaliza metadata ausente p/ {} (antes vinha null da
    // leitura direta): equivalente p/ o extrator de coordenadas.
    repo.findById.mockResolvedValueOnce({
      id: "loc-1",
      name: "Pituba",
      full_name: "Pituba, Salvador - BA",
      metadata: {},
    });
    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-1"),
    ).resolves.toEqual({
      id: "loc-1",
      name: "Pituba",
      full_name: "Pituba, Salvador - BA",
      metadata: {},
    });
  });
});
