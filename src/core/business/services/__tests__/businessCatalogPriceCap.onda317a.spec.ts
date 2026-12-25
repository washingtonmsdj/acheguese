import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));

import {
  businessCatalogService,
  CATALOG_PRICE_MAX,
  type CatalogInput,
} from "../businessCatalogService";

function query(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    single: vi.fn(),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  for (const method of [
    chain.select,
    chain.eq,
    chain.insert,
    chain.update,
    chain.delete,
  ])
    method.mockReturnValue(chain);
  chain.single.mockResolvedValue(result);
  return chain;
}

const input: CatalogInput = {
  kind: "product",
  name: "Item",
  description: "",
  price: null,
  active: true,
  category: "",
  image: null,
};

beforeEach(() => database.from.mockReset());

describe("businessCatalogService — teto de preço DECIMAL(10,2) (onda317a)", () => {
  it("rejeita preço acima do teto antes de escrever (produto e serviço)", async () => {
    await expect(
      businessCatalogService.save("owner", { ...input, price: 100_000_000 }),
    ).rejects.toThrow(/preço máximo/i);
    await expect(
      businessCatalogService.save("owner", {
        ...input,
        kind: "service",
        price: 999_999_999.99,
      }),
    ).rejects.toThrow(/preço máximo/i);
    expect(database.from).not.toHaveBeenCalled();
  });

  it("aceita o teto exato e preços comuns", async () => {
    expect(CATALOG_PRICE_MAX).toBe(99_999_999.99);
    const request = query({ data: { id: "p" }, error: null });
    database.from.mockReturnValue(request);
    await businessCatalogService.save("owner", {
      ...input,
      price: CATALOG_PRICE_MAX,
    });
    expect(request.insert).toHaveBeenCalledWith(
      expect.objectContaining({ preco: 99_999_999.99 }),
    );
  });
});
