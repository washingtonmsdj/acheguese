import { describe, expect, it } from "vitest";
import {
  catalogActiveLabel,
  catalogKindLabel,
  matchesBusinessCatalogSearch,
} from "./BusinessCatalogPage.search";

const item = {
  kind: "service" as const,
  name: "Instalação de Ar-Condicionado",
  description: "Atendimento em São Cristóvão",
  category: "Climatização",
  active: false,
};

describe("matchesBusinessCatalogSearch (onda 343B)", () => {
  it("acha sem acento e com multi-termo AND entre campos, em qualquer ordem", () => {
    expect(matchesBusinessCatalogSearch(item, "instalacao sao cristovao")).toBe(true);
    expect(matchesBusinessCatalogSearch(item, "climatizacao ar-condicionado")).toBe(true);
    expect(matchesBusinessCatalogSearch(item, "cristovao instalacao")).toBe(true);
  });

  it("pesquisa os rótulos exibidos (tipo e disponibilidade)", () => {
    expect(matchesBusinessCatalogSearch(item, "servico inativo")).toBe(true);
    expect(matchesBusinessCatalogSearch(item, "produto")).toBe(false);
    expect(matchesBusinessCatalogSearch(item, "ativo")).toBe(false);
  });

  it("consulta vazia/só espaços não filtra", () => {
    expect(matchesBusinessCatalogSearch(item, "")).toBe(true);
    expect(matchesBusinessCatalogSearch(item, "   ")).toBe(true);
  });

  it("termo impesquisável falha fechado, nunca lista tudo", () => {
    expect(matchesBusinessCatalogSearch(item, "%%%")).toBe(false);
    expect(matchesBusinessCatalogSearch(item, "___")).toBe(false);
    expect(matchesBusinessCatalogSearch(item, "%%% instalacao")).toBe(false);
  });

  it("termo ausente não casa (AND, não OR) e campos vazios são tolerados", () => {
    expect(matchesBusinessCatalogSearch(item, "instalacao piscina")).toBe(false);
    expect(
      matchesBusinessCatalogSearch(
        { kind: "product", name: "Açaí 500ml", description: "", category: "", active: true },
        "acai produto ativo",
      ),
    ).toBe(true);
  });

  it("rótulos são a fonte única exibida e pesquisável", () => {
    expect(catalogKindLabel("product")).toBe("Produto");
    expect(catalogKindLabel("service")).toBe("Serviço");
    expect(catalogActiveLabel(true)).toBe("Ativo");
    expect(catalogActiveLabel(false)).toBe("Inativo");
  });
});
