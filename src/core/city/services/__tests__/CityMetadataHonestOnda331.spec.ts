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
