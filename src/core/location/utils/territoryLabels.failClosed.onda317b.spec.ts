import { describe, expect, it } from "vitest";
import { getCategoryDescription, getTerritoryLabels } from "./territoryLabels";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";

const asResolved = (v: unknown) => v as ResolvedTerritory;
const loc = (type: string, name: unknown) =>
  asResolved({ kind: "location", location: { type, name } });

describe("territoryLabels fail-closed (onda 317B)", () => {
  it("mantém labels válidos e apara o nome", () => {
    const labels = getTerritoryLabels(loc("neighborhood", "  Pituba  "));
    expect(labels.level).toBe("district");
    expect(labels.name).toBe("Pituba");
    expect(labels.inTerritory).toBe("no bairro Pituba");
    expect(getTerritoryLabels(loc("city", "Salvador")).businessLabel).toBe(
      "Comercios de Salvador",
    );
    expect(
      getTerritoryLabels(
        asResolved({ kind: "group", group: { name: "Complexo do Nordeste" } }),
      ).inTerritory,
    ).toBe("no Complexo do Nordeste");
  });

  it("nome em branco/não-string nunca vira território afirmado", () => {
    for (const bad of ["", "   ", null, undefined, 42, {}, []]) {
      const labels = getTerritoryLabels(loc("city", bad));
      expect(labels.level).toBe("unknown");
      expect(labels.name).toBe("sua região");
      expect(labels.businessLabel).toBe("Empresas");
      expect(labels.inTerritory).toBe("na sua região");
    }
    const group = getTerritoryLabels(
      asResolved({ kind: "group", group: { name: "  " } }),
    );
    expect(group.level).toBe("unknown");
    expect(group.name).toBe("sua região");
  });

  it("país/tipo desconhecido não é apresentado como território escolhido", () => {
    for (const type of ["country", "planet", "", null]) {
      const labels = getTerritoryLabels(loc(type as string, "Brasil"));
      expect(labels.level).toBe("unknown");
      expect(labels.name).toBe("sua região");
    }
  });

  it("resolved malformado não quebra nem inventa nível", () => {
    for (const bad of [
      null,
      undefined,
      "salvador",
      42,
      { kind: "location" },
      { kind: "location", location: null },
      { kind: "group" },
      { kind: "group", group: null },
      { kind: "store", location: { type: "city", name: "Salvador" } },
    ]) {
      const labels = getTerritoryLabels(asResolved(bad));
      expect(labels.level).toBe("unknown");
      expect(labels.name).toBe("sua região");
    }
  });

  it("getCategoryDescription não quebra com base inválida", () => {
    expect(
      getCategoryDescription(null as unknown as string, loc("city", "Salvador")),
    ).toBe("");
    expect(
      getCategoryDescription(
        "Os melhores restaurantes do seu bairro",
        loc("city", "   "),
      ),
    ).toBe("Os melhores restaurantes da sua região");
  });
});
