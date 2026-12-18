import { describe, expect, it } from "vitest";
import { resolveBusinessDescription } from "./businessDescription";

describe("resolveBusinessDescription (onda 335A empresas1)", () => {
  it("sem descrição provada não inventa atendimento ativo", () => {
    expect(resolveBusinessDescription("")).toBeNull();
    expect(resolveBusinessDescription("   \n\t ")).toBeNull();
    expect(resolveBusinessDescription(null)).toBeNull();
    expect(resolveBusinessDescription(undefined)).toBeNull();
  });

  it("descrição provada passa aparada, conteúdo interno intacto", () => {
    expect(resolveBusinessDescription("  Padaria do bairro.  ")).toBe(
      "Padaria do bairro.",
    );
    expect(resolveBusinessDescription("Pães  e   bolos")).toBe("Pães  e   bolos");
  });
});
