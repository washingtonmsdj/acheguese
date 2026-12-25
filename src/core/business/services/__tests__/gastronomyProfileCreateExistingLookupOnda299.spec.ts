import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/core/business/services/resolveGastronomyBusinessId", () => ({
  resolveGastronomyBusinessId: vi.fn(async (id: string) => id),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { GastronomyProfileService } from "@/core/business/services/GastronomyProfileService";

/**
 * Onda 299A — setup do gestor: erro de leitura != "sem perfil".
 *
 * `createProfileForBusiness` ignorava o `error` da consulta de perfil
 * existente: falha de leitura virava "nao existe" e o insert de um perfil
 * (possivelmente duplicado) era tentado. No preparo do cardapio inicial,
 * menu criado sem `id` confirmado e categoria inserida sem confirmacao
 * tambem rendiam sucesso falso ("cardapio preparado" sem prova).
 */

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";
const PROFILE = { id: "profile-1", business_id: BUSINESS_ID, cuisine_type: "Pizzaria" };

type Response = { data: unknown; error: { message: string } | null };

let responses: Response[] = [];
let inserts: Array<{ table: string; payload: unknown }> = [];

function makeBuilder(table: string) {
  const next = () => {
    const response = responses.shift();
    if (!response) throw new Error(`resposta nao roteirizada para ${table}`);
    return response;
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "update", "eq", "order", "limit"]) {
    builder[method] = vi.fn(() => builder);
  }
  builder.insert = vi.fn((payload: unknown) => {
    inserts.push({ table, payload });
    return builder;
  });
  builder.maybeSingle = vi.fn(async () => next());
  builder.single = vi.fn(async () => next());
  builder.then = (resolve: (value: Response) => void) => resolve(next());
  return builder;
}

const ok = (data: unknown): Response => ({ data, error: null });
const fail = (message: string): Response => ({ data: null, error: { message } });

const create = () =>
  GastronomyProfileService.createProfileForBusiness({
    business_id: BUSINESS_ID,
    cuisine_type: "Pizzaria",
    price_range: "$$",
  });

describe("GastronomyProfileService.createProfileForBusiness (onda 299A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    responses = [];
    inserts = [];
    mocks.from.mockImplementation((table: string) => makeBuilder(table));
  });

  it("erro na consulta de perfil existente bloqueia sem tentar insert", async () => {
    responses = [fail("permission denied")];

    const result = await create();

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/permission denied/);
    expect(inserts).toEqual([]);
  });

  it("perfil existente segue recusado sem insert", async () => {
    responses = [ok({ id: "profile-0" })];

    const result = await create();

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/ja possui um perfil/);
    expect(inserts).toEqual([]);
  });

  it("caminho feliz: perfil novo com menu/categoria existentes", async () => {
    responses = [
      ok(null), // sem perfil
      ok(PROFILE), // insert perfil
      ok({ id: "menu-1" }), // menu existente
      ok({ id: "cat-1" }), // categoria existente
    ];

    const result = await create();

    expect(result.error).toBeNull();
    expect(result.data).toEqual(PROFILE);
  });

  it("menu criado sem id confirmado nao vira sucesso", async () => {
    responses = [
      ok(null),
      ok(PROFILE),
      ok(null), // sem menu
      ok({}), // insert menu sem id
      ok({ id: "cat-1" }), // (pre-fix) categoria "existente" de menu indefinido
    ];

    const result = await create();

    expect(result.data).toEqual(PROFILE);
    expect(result.error).toMatch(/cardapio inicial nao foi preparado/);
    expect(inserts.map((i) => i.table)).toEqual(["gastronomy_profiles", "menus"]);
  });

  it("categoria inicial sem confirmacao nao vira sucesso", async () => {
    responses = [
      ok(null),
      ok(PROFILE),
      ok({ id: "menu-1" }),
      ok(null), // sem categoria
      ok(null), // insert categoria sem linha confirmada
    ];

    const result = await create();

    expect(result.data).toEqual(PROFILE);
    expect(result.error).toMatch(/cardapio inicial nao foi preparado/);
  });
});
