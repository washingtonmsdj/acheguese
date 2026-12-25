import { beforeEach, describe, expect, it, vi } from "vitest";
const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));
import { businessCatalogService } from "../businessCatalogService";

function query(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  for (const method of [chain.select, chain.eq, chain.order, chain.range])
    method.mockReturnValue(chain);
  return chain;
}

function mockTables(products: unknown, services: unknown) {
  database.from.mockImplementation((table: string) =>
    query({ data: table === "business_products" ? products : services, error: null }),
  );
}

beforeEach(() => database.from.mockReset());

describe("businessCatalogService.list payload (onda318a)", () => {
  it("resposta sem payload de produtos é erro, nunca catálogo vazio", async () => {
    mockTables(null, []);
    await expect(businessCatalogService.list("owner")).rejects.toThrow(
      "Não foi possível carregar o catálogo",
    );
  });

  it("resposta sem payload de serviços não vira lista parcial só de produtos", async () => {
    mockTables(
      [{ id: "p", nome: "Livro", preco: null, ativo: true, created_at: "2026-01-01" }],
      null,
    );
    await expect(businessCatalogService.list("owner")).rejects.toThrow(
      "Não foi possível carregar o catálogo",
    );
  });

  it("payload que não é lista é erro, não vazio", async () => {
    mockTables({ id: "p" }, []);
    await expect(businessCatalogService.list("owner")).rejects.toThrow(
      "Não foi possível carregar o catálogo",
    );
  });

  it("listas vazias provadas continuam sendo catálogo vazio", async () => {
    mockTables([], []);
    await expect(businessCatalogService.list("owner")).resolves.toEqual([]);
  });
});
