import { describe, expect, it } from "vitest";
import { resolvePublicBusinessCategoryLabel } from "./businessCategories";

describe("resolvePublicBusinessCategoryLabel (onda339a)", () => {
  it("id de categoria vira rótulo canônico com acento, nunca o id cru", () => {
    expect(resolvePublicBusinessCategoryLabel("saude")).toBe("Saúde");
    expect(resolvePublicBusinessCategoryLabel("farmacia")).toBe("Farmácias");
    expect(resolvePublicBusinessCategoryLabel("servicos")).toBe("Serviços");
    expect(resolvePublicBusinessCategoryLabel("restaurante")).toBe("Gastronomia");
  });

  it("subcategoria canônica da categoria é exibida na grafia do catálogo", () => {
    expect(resolvePublicBusinessCategoryLabel("saude", "Clínica médica")).toBe("Clínica médica");
    // variante gravada sem acento/caixa casa e volta à grafia canônica
    expect(resolvePublicBusinessCategoryLabel("saude", "clinica medica")).toBe("Clínica médica");
    expect(resolvePublicBusinessCategoryLabel("restaurante", "padaria")).toBe("Padaria");
  });

  it("subcategoria de outra categoria ou desconhecida não é afirmada", () => {
    expect(resolvePublicBusinessCategoryLabel("saude", "Padaria")).toBe("Saúde");
    expect(resolvePublicBusinessCategoryLabel("saude", "  ")).toBe("Saúde");
    expect(resolvePublicBusinessCategoryLabel("saude", "segmento inventado")).toBe("Saúde");
  });

  it("categoria desconhecida cai em Outros e ausência é declarada", () => {
    expect(resolvePublicBusinessCategoryLabel("petshop")).toBe("Outros");
    expect(resolvePublicBusinessCategoryLabel("")).toBe("Categoria não informada");
    expect(resolvePublicBusinessCategoryLabel("   ")).toBe("Categoria não informada");
    expect(resolvePublicBusinessCategoryLabel(null)).toBe("Categoria não informada");
    expect(resolvePublicBusinessCategoryLabel(undefined)).toBe("Categoria não informada");
  });

  it("sem categoria, subcategoria canônica única ainda prova o rótulo", () => {
    expect(resolvePublicBusinessCategoryLabel("", "Padaria")).toBe("Padaria");
    expect(resolvePublicBusinessCategoryLabel(null, "inventada")).toBe("Categoria não informada");
  });
});
