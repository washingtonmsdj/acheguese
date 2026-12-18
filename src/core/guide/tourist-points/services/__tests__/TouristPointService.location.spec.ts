import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Validacao/resolucao territorial delegam `locations` ao owner
 * core/location (SSOT): findById, sem leitura direta da tabela; erro de
 * leitura lanca (erro != location invalida/nao encontrada/state vazio).
 */
const repo = { findById: vi.fn() };
const supabaseFrom = vi.fn();
const insert = vi.fn();

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));

import { TouristPointService } from "../TouristPointService";

const loc = (
  id: string,
  type: string,
  parent_id: string | null = null,
  status = "active",
) => ({ id, type, parent_id, status, slug: id, name: id });

beforeEach(() => {
  vi.clearAllMocks();
  insert.mockImplementation((payload: Record<string, unknown>) => ({
    select: () => ({
      single: async () => ({
        data: { id: "ponto-1", slug: "ponto", title: "Ponto", ...payload },
        error: null,
      }),
    }),
  }));
  supabaseFrom.mockImplementation((table: string) => {
    if (table !== "tourist_points") throw new Error(`leitura direta: ${table}`);
    return {
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      }),
      insert,
    };
  });
});

describe("TouristPointService.create (SSOT locations)", () => {
  it("cidade ativa: state/city do owner, sem ler locations direto", async () => {
    repo.findById.mockImplementation(async (id: string) =>
      id === "salvador" ? loc("salvador", "city", "ba") : loc("ba", "state"),
    );

    const created = await TouristPointService.create({
      location_id: "salvador",
      title: "Ponto",
    } as never);

    expect(created.state).toBe("ba");
    expect(created.city).toBe("salvador");
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ state: "ba", city: "salvador" }),
    );
    expect(supabaseFrom).toHaveBeenCalledWith("tourist_points");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });

  it("bairro ativo: city/state dos ancestrais via owner", async () => {
    const byId: Record<string, unknown> = {
      centro: loc("centro", "neighborhood", "salvador"),
      salvador: loc("salvador", "city", "ba"),
      ba: loc("ba", "state"),
    };
    repo.findById.mockImplementation(async (id: string) => byId[id] ?? null);

    await TouristPointService.create({
      location_id: "centro",
      title: "Ponto",
    } as never);

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ state: "ba", city: "salvador" }),
    );
  });

  it("ausente, inativa, tipo fora da policy e identidade divergente = invalida, sem insert", async () => {
    repo.findById.mockResolvedValueOnce(null);
    await expect(
      TouristPointService.create({ location_id: "x", title: "P" } as never),
    ).rejects.toThrow("location_id invalido: x");

    repo.findById.mockResolvedValueOnce(loc("x", "city", null, "inactive"));
    await expect(
      TouristPointService.create({ location_id: "x", title: "P" } as never),
    ).rejects.toThrow("location_id invalido: x");

    repo.findById.mockResolvedValueOnce(loc("ba", "state"));
    await expect(
      TouristPointService.create({ location_id: "ba", title: "P" } as never),
    ).rejects.toThrow("location_id invalido: ba");

    repo.findById.mockResolvedValueOnce(loc("outra", "city"));
    await expect(
      TouristPointService.create({ location_id: "x", title: "P" } as never),
    ).rejects.toThrow("location_id invalido: x");

    expect(insert).not.toHaveBeenCalled();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro do owner na validacao lanca (erro != invalida), sem insert", async () => {
    repo.findById.mockRejectedValue(new Error("57014"));

    await expect(
      TouristPointService.create({ location_id: "x", title: "P" } as never),
    ).rejects.toThrow("57014");
    expect(insert).not.toHaveBeenCalled();
  });

  it("erro do owner resolvendo pai lanca (erro != state vazio), sem insert", async () => {
    repo.findById
      .mockResolvedValueOnce(loc("salvador", "city", "ba"))
      .mockResolvedValueOnce(loc("salvador", "city", "ba"))
      .mockRejectedValueOnce(new Error("42501"));

    await expect(
      TouristPointService.create({
        location_id: "salvador",
        title: "P",
      } as never),
    ).rejects.toThrow("42501");
    expect(insert).not.toHaveBeenCalled();
  });

  it("cidade sem pai preserva state vazio; distrito sem pai = tipo nao suportado", async () => {
    repo.findById.mockResolvedValue(loc("solitaria", "city", null));
    await TouristPointService.create({
      location_id: "solitaria",
      title: "P",
    } as never);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ state: "", city: "solitaria" }),
    );

    repo.findById.mockResolvedValue(loc("orfao", "district", null));
    await expect(
      TouristPointService.create({ location_id: "orfao", title: "P" } as never),
    ).rejects.toThrow("tipo de location nao suportado: district");
  });
});
