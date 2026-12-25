import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  matchesClassifiedCondition,
  normalizeClassifiedSort,
  sortClassifieds,
} from "../classifieds.filters";

const ad = (id: string, price: number | null, created_at: string) => ({
  id,
  price,
  created_at,
});
const ads = [
  ad("caro", 900, "2026-12-10T00:00:00Z"),
  ad("consulta", null, "2026-12-17T00:00:00Z"),
  ad("barato", 50, "2026-12-01T00:00:00Z"),
  ad("gratis", 0, "2026-12-05T00:00:00Z"),
  ad("meio", 300, "2026-12-15T00:00:00Z"),
];
const ids = (list: typeof ads) => list.map((a) => a.id);

describe("classificados ordenação/condição (onda 292B)", () => {
  it("menor_price ordena de verdade; sob consulta por último, grátis primeiro", () => {
    expect(ids(sortClassifieds(ads, "menor_price"))).toEqual([
      "gratis",
      "barato",
      "meio",
      "caro",
      "consulta",
    ]);
  });

  it("maior_price ordena de verdade; sob consulta por último", () => {
    expect(ids(sortClassifieds(ads, "maior_price"))).toEqual([
      "caro",
      "meio",
      "barato",
      "gratis",
      "consulta",
    ]);
  });

  it("recente, legado recent e desconhecido caem na ordem real (created_at desc)", () => {
    const recent = ["consulta", "meio", "caro", "gratis", "barato"];
    expect(ids(sortClassifieds(ads, "recente"))).toEqual(recent);
    expect(ids(sortClassifieds(ads, "recent"))).toEqual(recent);
    expect(ids(sortClassifieds(ads, "relevante"))).toEqual(recent);
    expect(ids(sortClassifieds(ads, undefined))).toEqual(recent);
    expect(normalizeClassifiedSort("lixo")).toBe("recente");
  });

  it("não muta a lista original e desempata por recência/id", () => {
    const tied = [
      ad("b", 100, "2026-12-10T00:00:00Z"),
      ad("a", 100, "2026-12-10T00:00:00Z"),
      ad("c", 100, "2026-12-12T00:00:00Z"),
    ];
    expect(ids(sortClassifieds(tied, "menor_price"))).toEqual(["c", "a", "b"]);
    expect(ids(tied)).toEqual(["b", "a", "c"]);
  });

  it("condição desconhecida não passa em filtro de condição", () => {
    expect(matchesClassifiedCondition(undefined, "novo")).toBe(false);
    expect(matchesClassifiedCondition("", "usado")).toBe(false);
    expect(matchesClassifiedCondition("novo", "novo")).toBe(true);
    expect(matchesClassifiedCondition("usado", "novo")).toBe(false);
    expect(matchesClassifiedCondition(undefined, "todos")).toBe(true);
    expect(matchesClassifiedCondition("novo", undefined)).toBe(true);
  });

  it("fiação: hook ordena, default é recente e UI não promete relevante", () => {
    const hook = readFileSync("src/core/classifieds/hooks/useClassificados.ts", "utf8");
    expect(hook).toContain("sortClassifieds(filtered as ClassifiedData[], filters?.sortBy)");
    const page = readFileSync(
      "src/modules/classifieds/hooks/useClassificadosPage.ts",
      "utf8",
    );
    expect(page).toContain('sortBy: "recente"');
    expect(page).toContain("matchesClassifiedCondition(c.condition, filters.condition)");
    const types = readFileSync("src/modules/classifieds/sections/types.ts", "utf8");
    expect(types).not.toContain('"relevante"');
  });
});
