import { describe, expect, it } from "vitest";

import { AREAS, areaPath } from "@/app/pages/nordeste/areas";

describe("rotas do portal do Nordeste", () => {

  it("gera caminhos oficiais para todas as áreas", () => {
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
