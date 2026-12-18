import { describe, expect, it } from "vitest";
import { matchesHotspotSearch } from "./AdminMapa.search";

const hotspot = {
  name: "São Cristóvão",
  scope: "bairro",
  issueLabel: "Sem coordenadas",
  geographicPath: "Salvador / São Cristóvão",
  anchorCityName: "Salvador",
  coordinatesSource: null,
};

describe("matchesHotspotSearch (onda336b)", () => {
  it("sem termo lista tudo (comportamento atual)", () => {
    expect(matchesHotspotSearch(hotspot, "")).toBe(true);
    expect(matchesHotspotSearch(hotspot, "   ")).toBe(true);
  });

  it("ignora acento nos dois sentidos", () => {
    expect(matchesHotspotSearch(hotspot, "sao cristovao")).toBe(true);
    expect(matchesHotspotSearch(hotspot, "SÃO CRISTÓVÃO")).toBe(true);
  });

  it("multi-termo AND entre campos, fora de ordem", () => {
    expect(matchesHotspotSearch(hotspot, "cristovao coordenadas")).toBe(true);
    expect(matchesHotspotSearch(hotspot, "salvador bairro cristovao")).toBe(true);
    expect(matchesHotspotSearch(hotspot, "cristovao inexistente")).toBe(false);
  });

  it("termo impesquisável falha fechado, nunca lista tudo", () => {
    expect(matchesHotspotSearch(hotspot, "%%%")).toBe(false);
    expect(matchesHotspotSearch(hotspot, "___")).toBe(false);
  });

  it("campos ausentes não quebram", () => {
    expect(
      matchesHotspotSearch(
        { ...hotspot, geographicPath: null, anchorCityName: null },
        "cristovao",
      ),
    ).toBe(true);
  });
});
