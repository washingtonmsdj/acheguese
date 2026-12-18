import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));

import {
  businessCatalogService,
  CATALOG_FIELD_LIMITS,
  type CatalogInput,
} from "./businessCatalogService";

function query(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    single: vi.fn(),
  };
  for (const method of [
    chain.select,
    chain.eq,
    chain.insert,
    chain.update,
    chain.delete,
  ]) {
    method.mockReturnValue(chain);
  }
  chain.single.mockResolvedValue(result);
  return chain;
}

const service: CatalogInput = {
  kind: "service",
  name: "Aula",
  description: "",
  price: null,
  active: true,
  category: "",
  image: null,
};

beforeEach(() => database.from.mockReset());

describe("businessCatalogService contrato fail-closed (onda 309A)", () => {
  it("tipo desconhecido não vira serviço ao salvar", async () => {
    const input = { ...service, kind: "banana" } as unknown as CatalogInput;
    await expect(businessCatalogService.save("owner", input)).rejects.toThrow(
      "tipo",
    );
    expect(database.from).not.toHaveBeenCalled();
  });

  it("tipo desconhecido não apaga linha de serviço ao remover", async () => {
    const item = {
      ...service,
      id: "s1",
      createdAt: "2026-01-01",
      kind: "banana",
    } as never;
    await expect(
      businessCatalogService.remove("owner", item),
    ).rejects.toThrow("tipo");
    expect(database.from).not.toHaveBeenCalled();
  });

  it("serviço com categoria não descarta a categoria em silêncio", async () => {
    await expect(
      businessCatalogService.save("owner", { ...service, category: "Aulas" }),
    ).rejects.toThrow("categoria");
    expect(database.from).not.toHaveBeenCalled();
  });

  it("serviço com foto não descarta a foto em silêncio", async () => {
    await expect(
      businessCatalogService.save("owner", {
        ...service,
        image: "storage://media-assets/foto.jpg",
      }),
    ).rejects.toThrow("foto");
    expect(database.from).not.toHaveBeenCalled();
  });

  it.each([
    ["nome", { name: "n".repeat(CATALOG_FIELD_LIMITS.name + 1) }],
    [
      "descrição",
      { description: "d".repeat(CATALOG_FIELD_LIMITS.description + 1) },
    ],
    [
      "categoria",
      {
        kind: "product" as const,
        category: "c".repeat(CATALOG_FIELD_LIMITS.category + 1),
      },
    ],
  ])("rejeita %s acima do limite antes de gravar", async (_label, patch) => {
    await expect(
      businessCatalogService.save("owner", { ...service, ...patch }),
    ).rejects.toThrow("máximo");
    expect(database.from).not.toHaveBeenCalled();
  });

  it("produto exatamente nos limites salva", async () => {
    const request = query({ data: { id: "p1" }, error: null });
    database.from.mockReturnValue(request);
    await businessCatalogService.save("owner", {
      ...service,
      kind: "product",
      name: "n".repeat(CATALOG_FIELD_LIMITS.name),
      description: "d".repeat(CATALOG_FIELD_LIMITS.description),
      category: "c".repeat(CATALOG_FIELD_LIMITS.category),
    });
    expect(request.insert).toHaveBeenCalledOnce();
  });

  it("foto só com espaços grava null, não referência quebrada", async () => {
    const request = query({ data: { id: "p1" }, error: null });
    database.from.mockReturnValue(request);
    await businessCatalogService.save("owner", {
      ...service,
      kind: "product",
      image: "   ",
    });
    expect(request.insert).toHaveBeenCalledWith(
      expect.objectContaining({ imagem: null }),
    );
  });
});
