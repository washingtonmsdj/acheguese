import { describe, expect, it } from "vitest";
import { matchesManagedProfileSearch } from "./ManagedProfilesPanel.search";

const profile = {
  display_name: "Sebastião Conceição",
  handle: "sebastiao.conceicao",
  short_bio: "Padaria artesanal",
  bio: null,
  neighborhood: "São Cristóvão",
  city: "Salvador",
  profile_type: "business" as const,
};

describe("matchesManagedProfileSearch (onda 346B)", () => {
  it("acha sem acento e com multi-termo AND entre campos, em qualquer ordem", () => {
    expect(matchesManagedProfileSearch(profile, "sebastiao conceicao")).toBe(true);
    expect(matchesManagedProfileSearch(profile, "conceicao sebastiao")).toBe(true);
    expect(matchesManagedProfileSearch(profile, "cristovao sebastiao")).toBe(true);
    expect(matchesManagedProfileSearch(profile, "  SALVADOR   padaria ")).toBe(true);
  });

  it("também casa quando a consulta traz o acento e pesquisa o rótulo do tipo", () => {
    expect(matchesManagedProfileSearch(profile, "são cristóvão")).toBe(true);
    expect(matchesManagedProfileSearch(profile, "empresa conceicao")).toBe(true);
    expect(matchesManagedProfileSearch(profile, "motorista")).toBe(false);
  });

  it("consulta vazia/só espaços não filtra", () => {
    expect(matchesManagedProfileSearch(profile, "")).toBe(true);
    expect(matchesManagedProfileSearch(profile, "   ")).toBe(true);
  });

  it("termo impesquisável falha fechado, nunca lista tudo", () => {
    expect(matchesManagedProfileSearch(profile, "%%%")).toBe(false);
    expect(matchesManagedProfileSearch(profile, "___")).toBe(false);
    expect(matchesManagedProfileSearch(profile, "%%% sebastiao")).toBe(false);
  });

  it("termo ausente não casa (AND, não OR) e campos vazios são tolerados", () => {
    expect(matchesManagedProfileSearch(profile, "sebastiao piscina")).toBe(false);
    expect(
      matchesManagedProfileSearch(
        { display_name: "Açaí da Praça", profile_type: "personal" as const },
        "acai pessoal",
      ),
    ).toBe(true);
  });
});
