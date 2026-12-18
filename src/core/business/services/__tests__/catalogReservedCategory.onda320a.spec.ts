import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));

import {
  businessCatalogService,
  type CatalogInput,
} from "../businessCatalogService";

function query(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    single: vi.fn(),
  };
  for (const method of [chain.select, chain.eq, chain.insert, chain.update]) {
    method.mockReturnValue(chain);
  }
  chain.single.mockResolvedValue(result);
  return chain;
}

const product: CatalogInput = {
  kind: "product",
  name: "Bolo de cenoura",
  description: "",
  price: 25,
  active: true,
  category: "Doces",
  image: null,
};

beforeEach(() => database.from.mockReset());

describe("catálogo do gestor — categoria reservada (onda320a)", () => {
  // "todas" é o sentinela do filtro do catálogo público: categoria com
  // esse nome gera chip duplicado "Todas" e nunca pode ser filtrada.
  it.each(["todas", " Todas ", "TODAS"])(
    "rejeita a categoria reservada %j antes de escrever",
    async (category) => {
      await expect(
        businessCatalogService.save("owner", { ...product, category }),
      ).rejects.toThrow(/reservad/i);
      expect(database.from).not.toHaveBeenCalled();
    },
  );

  it("rejeita também ao editar item existente", async () => {
    await expect(
      businessCatalogService.save(
        "owner",
        { ...product, category: "todas" },
        "p1",
      ),
    ).rejects.toThrow(/reservad/i);
    expect(database.from).not.toHaveBeenCalled();
  });

  it("aceita categoria que apenas contém a palavra", async () => {
    const request = query({ data: { id: "p1" }, error: null });
    database.from.mockReturnValue(request);
    await businessCatalogService.save("owner", {
      ...product,
      category: "Todas as linhas",
    });
    expect(request.insert).toHaveBeenCalledWith(
      expect.objectContaining({ categoria: "Todas as linhas" }),
    );
  });

  it("aceita categoria comum", async () => {
    const request = query({ data: { id: "p1" }, error: null });
    database.from.mockReturnValue(request);
    await businessCatalogService.save("owner", product);
    expect(request.insert).toHaveBeenCalledWith(
      expect.objectContaining({ categoria: "Doces" }),
    );
  });
});
