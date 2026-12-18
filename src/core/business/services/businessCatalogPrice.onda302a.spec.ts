import { beforeEach, describe, expect, it, vi } from "vitest";
const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));
import { businessCatalogService, type CatalogInput } from "./businessCatalogService";

const input: CatalogInput = {
  kind: "product", name: "Item", description: "", price: null,
  active: true, category: "", image: null,
};
beforeEach(() => database.from.mockReset());

describe("businessCatalogService preço (onda302a)", () => {
  it("rejeita preço com mais de 2 casas antes de escrever (nunca arredonda em silêncio)", async () => {
    await expect(
      businessCatalogService.save("owner", { ...input, price: 10.999 }),
    ).rejects.toThrow("preço válido");
    expect(database.from).not.toHaveBeenCalled();
  });
  it("aceita 2 casas exatas e zero (grátis ≠ sem preço)", async () => {
    const chain = {
      insert: vi.fn(), select: vi.fn(),
      single: vi.fn().mockResolvedValue({ data: { id: "p" }, error: null }),
    };
    chain.insert.mockReturnValue(chain);
    chain.select.mockReturnValue(chain);
    database.from.mockReturnValue(chain);
    await businessCatalogService.save("owner", { ...input, price: 1500 });
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ preco: 1500 }));
    await businessCatalogService.save("owner", { ...input, price: 0 });
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ preco: 0 }));
  });
});
