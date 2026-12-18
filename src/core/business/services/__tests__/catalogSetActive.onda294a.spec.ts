import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));

import { businessCatalogService } from "../businessCatalogService";

function query(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    update: vi.fn(),
    single: vi.fn(),
  };
  for (const method of [chain.select, chain.eq, chain.update]) {
    method.mockReturnValue(chain);
  }
  chain.single.mockResolvedValue(result);
  return chain;
}

describe("businessCatalogService.setActive (onda294a)", () => {
  beforeEach(() => database.from.mockReset());

  it("produto: update parcial só de ativo, com escopo do dono", async () => {
    const request = query({ data: { id: "p1" }, error: null });
    database.from.mockReturnValue(request);

    await businessCatalogService.setActive(
      "owner",
      { id: "p1", kind: "product" },
      false,
    );

    expect(database.from).toHaveBeenCalledWith("business_products");
    // Nada de nome/preço/categoria/imagem: ativar/desativar não pode
    // reverter edição feita depois da leitura da lista (snapshot velho).
    expect(request.update).toHaveBeenCalledWith({ ativo: false });
    expect(request.eq).toHaveBeenCalledWith("profile_id", "owner");
    expect(request.eq).toHaveBeenCalledWith("id", "p1");
  });

  it("serviço: update parcial só de is_active, com escopo do dono", async () => {
    const request = query({ data: { id: "s1" }, error: null });
    database.from.mockReturnValue(request);

    await businessCatalogService.setActive(
      "owner",
      { id: "s1", kind: "service" },
      true,
    );

    expect(database.from).toHaveBeenCalledWith("business_services");
    expect(request.update).toHaveBeenCalledWith({ is_active: true });
    expect(request.eq).toHaveBeenCalledWith("business_id", "owner");
    expect(request.eq).toHaveBeenCalledWith("id", "s1");
  });

  it("sem linha atualizada não é sucesso", async () => {
    database.from.mockReturnValue(query({ data: null, error: null }));
    await expect(
      businessCatalogService.setActive(
        "owner",
        { id: "p1", kind: "product" },
        false,
      ),
    ).rejects.toThrow("Não foi possível atualizar a disponibilidade");
  });

  it("erro do banco propaga", async () => {
    database.from.mockReturnValue(
      query({ data: null, error: new Error("Sem acesso") }),
    );
    await expect(
      businessCatalogService.setActive(
        "owner",
        { id: "s1", kind: "service" },
        false,
      ),
    ).rejects.toThrow("Sem acesso");
  });
});
