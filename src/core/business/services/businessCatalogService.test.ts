import { beforeEach, describe, expect, it, vi } from "vitest";
const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));
import { businessCatalogService, type CatalogInput } from "./businessCatalogService";

function query(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn(), insert: vi.fn(), update: vi.fn(), delete: vi.fn(), single: vi.fn(),
    then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
  };
  for (const method of [chain.select, chain.eq, chain.order, chain.range, chain.insert, chain.update, chain.delete]) method.mockReturnValue(chain);
  chain.single.mockResolvedValue(result);
  return chain;
}
const input: CatalogInput = { kind: "service", name: "Aula", description: "", price: null, active: false, category: "", image: null };
beforeEach(() => database.from.mockReset());
describe("businessCatalogService", () => {
  it("reads both tables, preserving inactive items and unset prices", async () => {
    const products = query({ data: [{ id: "p", nome: "Livro", preco: null, ativo: false, created_at: "2026-01-01" }], error: null });
    const services = query({ data: [{ id: "s", name: "Aula", price: 0, is_active: true, duration: 60, created_at: "2026-01-01" }], error: null });
    database.from.mockReturnValueOnce(products).mockReturnValueOnce(services);
    const result = await businessCatalogService.list("owner");
    expect(products.eq).toHaveBeenCalledWith("profile_id", "owner");
    expect(services.eq).toHaveBeenCalledWith("business_id", "owner");
    expect(result[0]).toMatchObject({ kind: "product", price: null, active: false });
    expect(services.order).toHaveBeenCalledWith("name", { ascending: true });
    expect(result[1]).toMatchObject({ kind: "service", price: 0, active: true, duration: 60 });
  });
  it("updates services using the actual is_active column and owner scope", async () => {
    const request = query({ data: { id: "s" }, error: null });
    database.from.mockReturnValue(request);
    await businessCatalogService.save("owner", input, "s");
    expect(request.update).toHaveBeenCalledWith({ name: "Aula", description: null, price: null, is_active: false });
    expect(request.eq).toHaveBeenCalledWith("business_id", "owner");
    expect(request.eq).toHaveBeenCalledWith("id", "s");
  });
  it("stores optional product price as null, not zero", async () => {
    const request = query({ data: { id: "p" }, error: null });
    database.from.mockReturnValue(request);
    await businessCatalogService.save("owner", { ...input, kind: "product" });
    expect(request.insert).toHaveBeenCalledWith(expect.objectContaining({ profile_id: "owner", preco: null, ativo: false }));
  });
  it("rejects invalid prices before writing", async () => {
    await expect(businessCatalogService.save("owner", { ...input, price: -1 })).rejects.toThrow("preço válido");
    expect(database.from).not.toHaveBeenCalled();
  });
  it("does not report success if an update returns no row", async () => {
    database.from.mockReturnValue(query({ data: null, error: null }));
    await expect(businessCatalogService.save("owner", input, "s")).rejects.toThrow("Não foi possível salvar");
  });
  it("surfaces read errors instead of claiming an empty catalog", async () => {
    database.from.mockReturnValue(query({ data: null, error: new Error("Sem acesso") }));
    await expect(businessCatalogService.list("owner")).rejects.toThrow("Sem acesso");
  });

  it("pages past a full page instead of silently truncating the catalog", async () => {
    const fullPage = Array.from({ length: 500 }, (_, index) => ({
      id: `p${index}`, nome: `Item ${index}`, preco: null, ativo: true, created_at: "2026-01-01",
    }));
    const tail = [{ id: "p500", nome: "Item 500", preco: null, ativo: true, created_at: "2026-01-01" }];
    const productPages = [{ data: fullPage, error: null }, { data: tail, error: null }];
    const products = query(productPages[0]);
    products.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve(productPages.shift()).then(resolve);
    const services = query({ data: [], error: null });
    database.from.mockImplementation((table: string) =>
      table === "business_products" ? products : services,
    );
    const result = await businessCatalogService.list("owner");
    expect(result).toHaveLength(501);
    expect(result.at(-1)).toMatchObject({ id: "p500" });
    expect(products.range).toHaveBeenCalledWith(0, 499);
    expect(products.range).toHaveBeenCalledWith(500, 999);
    expect(products.order).toHaveBeenCalledWith("id", { ascending: false });
  });
  it("propagates an error on a later page instead of returning a partial catalog", async () => {
    const fullPage = Array.from({ length: 500 }, (_, index) => ({
      id: `p${index}`, nome: `Item ${index}`, preco: null, ativo: true, created_at: "2026-01-01",
    }));
    const productPages = [
      { data: fullPage, error: null },
      { data: null, error: new Error("Falha na segunda página") },
    ];
    const products = query(productPages[0]);
    products.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve(productPages.shift()).then(resolve);
    const services = query({ data: [], error: null });
    database.from.mockImplementation((table: string) =>
      table === "business_products" ? products : services,
    );
    await expect(businessCatalogService.list("owner")).rejects.toThrow("segunda página");
  });
});
