import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("public how-it-works profile examples", () => {
  const source = readFileSync("src/app/pages/ComoFuncionaPage.tsx", "utf8");

  it("explains participation without presenting fictional identities as real users", () => {
    // A página foi redesenhada (guia territorial): não há mais seção de
    // tipos de perfil com exemplos. O contrato atual é explorar sem conta
    // e participar com conta, gerenciando os próprios perfis.
    expect(source).toContain("Sem conta");
    expect(source).toContain("Com sua conta");
    expect(source).toContain("gerencie seus perfis");
    expect(source).toContain("Explore sem cadastro");

    expect(source).not.toContain("Ana Oliveira");
    expect(source).not.toContain("Sabores da Ana");
    expect(source).not.toContain("Ana Serviços");
    expect(source).not.toContain("persona-morador.jpg");
    expect(source).not.toContain("persona-comerciante.jpg");
    expect(source).not.toContain("persona-prestador.jpg");
  });
});
