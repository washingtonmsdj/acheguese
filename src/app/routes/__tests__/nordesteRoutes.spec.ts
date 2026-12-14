import { describe, expect, it } from "vitest";

import { AREAS, areaPath } from "@/app/pages/nordeste/areas";
import { toOfficialNordestePath } from "../sections/nordesteLegacyPath";

describe("rotas do portal do Nordeste", () => {
  it("redireciona o prefixo de teste para a URL oficial", () => {
    expect(toOfficialNordestePath("/home-nordeste")).toBe("/");
    expect(toOfficialNordestePath("/home-nordeste/")).toBe("/");
    expect(toOfficialNordestePath("/home-nordeste/gastronomia")).toBe("/gastronomia");
    expect(toOfficialNordestePath("/home-nordeste/gastronomia/exemplo")).toBe(
      "/gastronomia/exemplo",
    );
  });

  it("colapsa barras duplicadas sem gerar URL protocol-relative", () => {
    expect(toOfficialNordestePath("/home-nordeste//gastronomia")).toBe("/gastronomia");
    expect(toOfficialNordestePath("/home-nordeste/gastronomia//exemplo/")).toBe(
      "/gastronomia/exemplo",
    );
    expect(toOfficialNordestePath("/home-nordeste//", "?a=1", "#x")).toBe("/?a=1#x");
  });

  it("preserva query e hash no redirecionamento", () => {
    expect(
      toOfficialNordestePath("/home-nordeste/comercio", "?q=farm%C3%A1cia&bairro=santa-cruz", "#lista"),
    ).toBe("/comercio?q=farm%C3%A1cia&bairro=santa-cruz#lista");
  });

  it("gera caminhos oficiais para todas as áreas, sem prefixo de teste", () => {
    for (const area of AREAS) {
      expect(areaPath(area.slug)).toBe(`/${area.slug}`);
    }
    expect(areaPath("comercio", { q: "padaria" })).toBe("/comercio?q=padaria");
  });

  it("nenhuma área colide com rotas da árvore territorial ou de conta", () => {
    const taken = new Set([
      "ba", "br", "brasil", "login", "cadastro", "central", "admin", "conta", "empresas",
      "mapa", "busca", "buscar", "perto-de-mim", "como-funciona", "sobre", "contato",
      "termos", "privacidade", "status", "onboarding", "q", "p", "u",
    ]);
    for (const area of AREAS) expect(taken.has(area.slug)).toBe(false);
  });
});
