import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 331A admin-painel: o painel de indicadores da cidade
// (AdminCityMetadata) dependia de listCities/getCityMetadataById
// rejeitarem em erro para mostrar falha+retry (279), mas o servico
// engolia o erro: catch -> [] / null. Resultado em producao: erro de
// leitura virava "Nenhuma cidade cadastrada" e formulario zerado
// salvavel por cima dos indicadores reais. Erro tem que propagar;
// vazio confirmado continua vazio.

const db = vi.hoisted(() => ({
  payload: { data: null as unknown, error: null as { message: string } | null },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: () => Promise.resolve(db.payload),
        eq: () => ({ single: () => Promise.resolve(db.payload) }),
      }),
    }),
  },
}));

import { CityService } from "../CityService";
import { parseCityMetadataForm } from "@/modules/admin/pages/AdminCityMetadata.model";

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

describe("CityService leituras do painel admin (onda 331A)", () => {
  beforeEach(() => {
    db.payload = { data: null, error: null };
  });

  it("listCities propaga erro em vez de inventar lista vazia", async () => {
    db.payload = { data: null, error: { message: "falha de rede" } };
    await expect(CityService.listCities()).rejects.toThrow("falha de rede");
  });

  it("listCities sem data e sem erro nao vira vazio confirmado", async () => {
    db.payload = { data: null, error: null };
    await expect(CityService.listCities()).rejects.toThrow();
  });

  it("listCities vazia confirmada continua vazia", async () => {
    db.payload = { data: [], error: null };
    await expect(CityService.listCities()).resolves.toEqual([]);
  });

  it("getCityMetadataById propaga erro em vez de null salvavel", async () => {
    db.payload = { data: null, error: { message: "sem permissao" } };
    await expect(CityService.getCityMetadataById("salvador-ba")).rejects.toThrow(
      "sem permissao",
    );
  });

  it("getCityMetadataById sem linha nao devolve registro fantasma", async () => {
    db.payload = { data: null, error: null };
    await expect(CityService.getCityMetadataById("x")).rejects.toThrow();
  });
});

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
