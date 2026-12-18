import { describe, expect, it } from "vitest";

import { parseAuthIdentifier } from "../authIdentifier";

describe("parseAuthIdentifier (onda 287A)", () => {
  it("trata @joao, @@joao e joao como o mesmo username", () => {
    for (const input of ["joao", "@joao", "@@joao", "  @Joao_Silva  "]) {
      expect(parseAuthIdentifier(input)?.kind).toBe("username");
    }
    expect(parseAuthIdentifier("@@joao")?.value).toBe("joao");
    expect(parseAuthIdentifier("  @Joao_Silva  ")?.value).toBe("joao_silva");
  });

  it("rejeita username vazio ou fora do formato canônico em vez de rotear", () => {
    for (const input of [
      "",
      "   ",
      "@",
      "@@",
      "ab",
      "@ab",
      "1joao",
      "joao silva",
      "joao.silva",
      "joão",
      "a".repeat(31),
    ]) {
      expect(parseAuthIdentifier(input), input).toBeNull();
    }
  });

  it("aceita e-mail bem-formado e normaliza para minúsculas", () => {
    expect(parseAuthIdentifier("  Joao@Exemplo.COM ")).toEqual({
      kind: "email",
      raw: "Joao@Exemplo.COM",
      value: "joao@exemplo.com",
    });
  });

  it("rejeita e-mail malformado em vez de mandar para a rota de e-mail", () => {
    for (const input of [
      "joao@",
      "@joao@exemplo.com",
      "a b@exemplo.com",
      "joao@.com",
      "joao@exemplo.",
      "joao@exemplo..com",
      "joao@@exemplo.com",
    ]) {
      expect(parseAuthIdentifier(input), input).toBeNull();
    }
  });
});
