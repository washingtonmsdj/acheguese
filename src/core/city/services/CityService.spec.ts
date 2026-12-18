import { beforeEach, describe, expect, it, vi } from "vitest";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({ supabase: { from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import {
  CityService,
  buildCityMetadataPatch,
  type CityMetadata,
} from "./CityService";

const current: CityMetadata = {
  id: "salvador-ba",
  city: "Salvador",
  state: "BA",
  population: 2_400_000,
  districts_count: 170,
  active_businesses: 50_000,
  schools_count: 1_200,
  professionals_count: 8_000,
  bus_lines_count: 300,
  description: "Capital da Bahia.",
  founded_year: 1549,
  area_km2: 693.8,
};

const unchangedForm = {
  population: "2400000",
  districts_count: "170",
  active_businesses: "50000",
  schools_count: "1200",
  professionals_count: "8000",
  bus_lines_count: "300",
  description: "Capital da Bahia.",
  founded_year: "1549",
  area_km2: "693.8",
};

describe("buildCityMetadataPatch (merge parcial admin)", () => {
  it("formulário inalterado gera patch vazio, sem sobrescrever nada", () => {
    expect(buildCityMetadataPatch(current, unchangedForm)).toEqual({});
  });

  it("só o campo editado entra no patch", () => {
    expect(
      buildCityMetadataPatch(current, {
        ...unchangedForm,
        population: "2500000",
      }),
    ).toEqual({ population: 2_500_000 });
  });

  it("campo em branco preserva o valor atual, não vira 0/null/vazio", () => {
    expect(
      buildCityMetadataPatch(current, {
        population: "",
        districts_count: "  ",
        description: "",
        founded_year: "",
        area_km2: null,
      }),
    ).toEqual({});
  });

  it("valor inválido ou negativo é ignorado, não apaga o atual", () => {
    expect(
      buildCityMetadataPatch(current, {
        population: "abc",
        schools_count: "-5",
        area_km2: "NaN",
      }),
    ).toEqual({});
  });

  it("zero explícito digitado continua sendo zero", () => {
    expect(
      buildCityMetadataPatch(current, { bus_lines_count: "0" }),
    ).toEqual({ bus_lines_count: 0 });
  });
});

describe("CityService erro de leitura != vazio/sucesso", () => {
  beforeEach(() => from.mockReset());

  it("getCityMetadataById propaga erro em vez de retornar null", async () => {
    const single = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "boom" } });
    const eq = vi.fn().mockReturnValue({ single });
    from.mockReturnValue({ select: vi.fn().mockReturnValue({ eq }) });

    await expect(CityService.getCityMetadataById("salvador-ba")).rejects.toEqual(
      { message: "boom" },
    );
  });

  it("listCities propaga erro em vez de retornar lista vazia", async () => {
    const order = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "boom" } });
    from.mockReturnValue({ select: vi.fn().mockReturnValue({ order }) });

    await expect(CityService.listCities()).rejects.toEqual({
      message: "boom",
    });
  });

  it("updateCityMetadata com patch vazio não é sucesso e não chama o banco", async () => {
    await expect(
      CityService.updateCityMetadata("salvador-ba", {}),
    ).rejects.toThrow("Nenhuma alteração");
    await expect(
      CityService.updateCityMetadata("salvador-ba", {
        population: undefined,
      }),
    ).rejects.toThrow("Nenhuma alteração");
    expect(from).not.toHaveBeenCalled();
  });

  it("updateCityMetadata envia só o patch parcial, sem undefined", async () => {
    const select = vi
      .fn()
      .mockResolvedValue({ data: [{ id: "salvador-ba" }], error: null });
    const eq = vi.fn().mockReturnValue({ select });
    const update = vi.fn().mockReturnValue({ eq });
    from.mockReturnValue({ update });

    await CityService.updateCityMetadata("salvador-ba", {
      population: 2_500_000,
      description: undefined,
    });

    expect(update).toHaveBeenCalledWith({ population: 2_500_000 });
  });
});
