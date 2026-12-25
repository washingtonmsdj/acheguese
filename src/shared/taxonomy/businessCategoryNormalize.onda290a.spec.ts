import { describe, expect, it } from "vitest";
import {
  getBusinessCategoryLabel,
  normalizeBusinessCategoryId,
} from "./businessCategories";

/**
 * Onda 290A (empresas2) — categoria real virava "outros" no Gestor.
 *
 * EditarEmpresaPage tinha um normalizador local divergente do SSOT da
 * taxonomia: valores que o restante do sistema exibe corretamente
 * ("gastronomia" → Gastronomia, "Farmácia" → Farmácias) caíam em "outros"
 * no formulário, e qualquer salvar (mesmo editando só o telefone)
 * sobrescrevia a categoria persistida. O local foi removido; os aliases
 * que só ele conhecia foram fundidos no SSOT.
 */
describe("normalizeBusinessCategoryId (onda 290A)", () => {
  it("aliases que o SSOT já conhecia não viram outros", () => {
    expect(normalizeBusinessCategoryId("gastronomia")).toBe("restaurante");
    expect(normalizeBusinessCategoryId("Farmácia")).toBe("farmacia");
    expect(normalizeBusinessCategoryId("drogaria")).toBe("farmacia");
    expect(normalizeBusinessCategoryId("clínica")).toBe("saude");
    expect(normalizeBusinessCategoryId("academia")).toBe("lazer");
  });

  it("aliases que só o normalizador local do Gestor conhecia são preservados", () => {
    expect(normalizeBusinessCategoryId("alimentação")).toBe("restaurante");
    expect(normalizeBusinessCategoryId("beleza")).toBe("servicos");
    expect(normalizeBusinessCategoryId("Beleza e estética")).toBe("servicos");
    expect(normalizeBusinessCategoryId("construção")).toBe("servicos");
    expect(normalizeBusinessCategoryId("tecnologia")).toBe("servicos");
    expect(normalizeBusinessCategoryId("varejo")).toBe("mercado");
    expect(normalizeBusinessCategoryId("educação")).toBe("educacao");
    expect(normalizeBusinessCategoryId("saúde")).toBe("saude");
  });

  it("categoria canônica passa intacta e desconhecida continua outros", () => {
    expect(normalizeBusinessCategoryId("restaurante")).toBe("restaurante");
    expect(normalizeBusinessCategoryId("outros")).toBe("outros");
    expect(normalizeBusinessCategoryId("petshop-inexistente")).toBe("outros");
    expect(normalizeBusinessCategoryId("")).toBe("outros");
    expect(normalizeBusinessCategoryId(null)).toBe("outros");
    expect(normalizeBusinessCategoryId(undefined)).toBe("outros");
  });

  it("rótulo exibido e valor do formulário concordam (mesmo SSOT)", () => {
    for (const raw of ["gastronomia", "Farmácia", "varejo", "beleza"]) {
      expect(getBusinessCategoryLabel(raw)).toBe(
        getBusinessCategoryLabel(normalizeBusinessCategoryId(raw)),
      );
      expect(normalizeBusinessCategoryId(raw)).not.toBe("outros");
    }
  });
});
