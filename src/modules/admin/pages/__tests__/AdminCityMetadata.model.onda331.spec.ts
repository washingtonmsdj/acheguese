import { describe, expect, it } from "vitest";
import { parseCityMetadataForm } from "../AdminCityMetadata.model";

// Onda 331A (trecho movido da spec core CityMetadataHonestOnda331: core
// nao importa modules — validate:deps).

const validForm = {
  population: "2900000",
  districts_count: "163",
  active_businesses: "12000",
  schools_count: "800",
  professionals_count: "5000",
  bus_lines_count: "450",
  description: "Capital baiana",
  founded_year: "1549",
  area_km2: "693.45",
};

describe("parseCityMetadataForm (onda 331A)", () => {
  it("formulario valido grava os valores digitados", () => {
    const result = parseCityMetadataForm(validForm, 2026);
    expect(result).toEqual({
      ok: true,
      values: {
        population: 2900000,
        districts_count: 163,
        active_businesses: 12000,
        schools_count: 800,
        professionals_count: 5000,
        bus_lines_count: 450,
        description: "Capital baiana",
        founded_year: 1549,
        area_km2: 693.45,
      },
    });
  });

  it("campo de contagem limpo nao grava 0 inventado", () => {
    const result = parseCityMetadataForm({ ...validForm, population: "" }, 2026);
    expect(result.ok).toBe(false);
  });

  it("contagem negativa ou fracionaria e recusada", () => {
    expect(parseCityMetadataForm({ ...validForm, schools_count: "-1" }, 2026).ok).toBe(false);
    expect(parseCityMetadataForm({ ...validForm, schools_count: "1.5" }, 2026).ok).toBe(false);
  });

  it("zero explicito continua zero medido", () => {
    const result = parseCityMetadataForm({ ...validForm, bus_lines_count: "0" }, 2026);
    expect(result.ok && result.values.bus_lines_count).toBe(0);
  });

  it("ano futuro/fracionario e area negativa sao recusados; vazios viram null", () => {
    expect(parseCityMetadataForm({ ...validForm, founded_year: "3000" }, 2026).ok).toBe(false);
    expect(parseCityMetadataForm({ ...validForm, area_km2: "-2" }, 2026).ok).toBe(false);
    const cleared = parseCityMetadataForm(
      { ...validForm, founded_year: "", area_km2: "" },
      2026,
    );
    expect(cleared.ok && cleared.values.founded_year).toBeNull();
    expect(cleared.ok && cleared.values.area_km2).toBeNull();
  });
});
