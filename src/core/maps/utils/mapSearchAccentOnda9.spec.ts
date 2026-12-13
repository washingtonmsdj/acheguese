import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { matchesMapEntitySearch } from "./mapMarkerSearch";

const entity = {
  title: "Farmácia São Cristóvão",
  metadata: { category: "Saúde" },
};

describe("matchesMapEntitySearch (onda 9)", () => {
  it("acha sem acento, nos dois sentidos", () => {
    expect(matchesMapEntitySearch(entity, "farmacia")).toBe(true);
    expect(matchesMapEntitySearch(entity, "sao cristovao")).toBe(true);
    expect(matchesMapEntitySearch({ title: "Padaria Pão Quente" }, "pão")).toBe(
      true,
    );
  });

  it("consulta com vários termos exige todos, em qualquer campo", () => {
    expect(matchesMapEntitySearch(entity, "farmacia saude")).toBe(true);
    expect(matchesMapEntitySearch(entity, "farmacia padaria")).toBe(false);
  });

  it("categoria não-string não quebra nem casa", () => {
    expect(
      matchesMapEntitySearch(
        { title: "Loja", metadata: { category: 42 } },
        "42",
      ),
    ).toBe(false);
    expect(matchesMapEntitySearch({ title: "Loja" }, "loja")).toBe(true);
    expect(matchesMapEntitySearch({}, "loja")).toBe(false);
    expect(matchesMapEntitySearch(entity, "  ")).toBe(true);
  });
});

describe("fronteiras v3 sem filtro cru (onda 9)", () => {
  const files = [
    "../components/v3/controls/MapSearchControl.tsx",
    "../components/v3/MapLibreAdapterRuntime.tsx",
  ];
  for (const file of files) {
    it(`${file} usa matchesMapEntitySearch, sem toLowerCase().includes`, () => {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(source).toContain("matchesMapEntitySearch");
      expect(source).not.toContain("toLowerCase().includes");
    });
  }
});
