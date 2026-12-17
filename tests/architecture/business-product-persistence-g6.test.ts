import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("G6 Business product persistence", () => {
  it("writes the canonical business_products schema through generated Supabase types", () => {
    const mutations = read("src/core/business/services/business.mutations.ts");
    // Writer unico do catalogo (pilha Empresas): businessCatalogService;
    // business.mutations nao escreve business_products.
    const catalog = read(
      "src/core/business/services/businessCatalogService.ts",
    );
    const generated = read("src/integrations/supabase/types.generated.ts");

    expect(generated).toContain("business_products: {");
    for (const column of [
      "nome:",
      "descricao:",
      "preco:",
      "preco_promocional:",
      "imagem:",
      "categoria:",
      "estoque:",
      "ativo:",
      "destaque:",
      "promocao:",
      "profile_id:",
    ]) {
      expect(generated).toContain(column);
    }

    expect(mutations).not.toContain('.from("business_products")');
    expect(catalog).toContain('.from("business_products")');
    expect(catalog).toContain("nome: input.name.trim()");
    expect(catalog).toContain("descricao: input.description.trim() || null");
    expect(catalog).toContain("preco: input.price");
    expect(catalog).toContain("categoria: input.category.trim() || null");
    expect(catalog).toContain("imagem: input.image?.trim() || null");
    expect(catalog).not.toContain("ProductInsertRow");
  });

  it("does not revive the stale English database column projection", () => {
    const catalog = read(
      "src/core/business/services/businessCatalogService.ts",
    );
    const start = catalog.indexOf('if (input.kind === "product")');
    const end = catalog.indexOf("} else {", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const insertBlock = catalog.slice(start, end);

    for (const staleColumn of [
      "name:",
      "description:",
      "price:",
      "promotional_price:",
      "image_url:",
      "category:",
      "stock:",
      "active:",
      "featured:",
      "promotion:",
    ]) {
      expect(insertBlock).not.toContain(`\n      ${staleColumn}`);
    }
  });
});
