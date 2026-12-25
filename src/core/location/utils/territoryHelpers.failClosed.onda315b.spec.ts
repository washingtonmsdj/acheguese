import { describe, expect, it } from "vitest";
import {
  extractCityStateFromPath,
  formatCityState,
  getCityStateFromGroup,
  getCityStateFromLocation,
  getCityStateFromResolved,
} from "./territoryHelpers";

const EMPTY = { city: "", state: "" };
const asAny = (value: unknown): any => value;

describe("territoryHelpers fail-closed (onda 315B)", () => {
  it("lê as duas formas canônicas sem deslocar cidade/UF", () => {
    expect(extractCityStateFromPath("/br/ba/salvador/nordeste-de-amaralina")).toEqual({
      city: "Salvador",
      state: "BA",
    });
    // Forma pública equivalente (sem /br): antes virava { city: "Pituba", state: "SALVADOR" }.
    expect(extractCityStateFromPath("/ba/salvador/pituba")).toEqual({
      city: "Salvador",
      state: "BA",
    });
    expect(extractCityStateFromPath("/br/ba/salvador")).toEqual({
      city: "Salvador",
      state: "BA",
    });
  });

  it("caminho inválido nunca vira cidade/UF inventados", () => {
    for (const path of [
      "",
      "   ",
      "/br/ba",
      "/br/xx/salvador/pituba",
      "/br/bahia/salvador/pituba",
      "/br/ba/../admin",
      "/br/ba/salvador/pituba/extra",
      "/br/ba/salvador?next=/admin",
      "/br/ba/salvador%2fpituba",
      "/br/ba/SALVADOR/pituba",
      "/us/ca/los-angeles",
      null,
      undefined,
      42,
      {},
    ]) {
      expect(extractCityStateFromPath(asAny(path))).toEqual(EMPTY);
    }
  });

  it("location ausente/malformada não quebra nem inventa território", () => {
    expect(getCityStateFromLocation(asAny(null))).toEqual(EMPTY);
    expect(getCityStateFromLocation(asAny({}))).toEqual(EMPTY);
    expect(
      getCityStateFromLocation(asAny({ geographic_path: "/ba/salvador/barra" })),
    ).toEqual({ city: "Salvador", state: "BA" });
  });

  it("grupo: membros divergentes não apresentam a cidade do primeiro como do grupo", () => {
    const member = (geographic_path: string) => ({ geographic_path });
    expect(
      getCityStateFromGroup(
        asAny({
          members: [member("/br/ba/salvador/barra"), member("/ba/salvador/pituba")],
          metadata: {},
        }),
      ),
    ).toEqual({ city: "Salvador", state: "BA" });
    expect(
      getCityStateFromGroup(
        asAny({
          members: [member("/br/ba/salvador/barra"), member("/br/ba/lauro-de-freitas/centro")],
          metadata: {},
        }),
      ),
    ).toEqual(EMPTY);
    // Primeiro membro inválido não mascara membro válido seguinte.
    expect(
      getCityStateFromGroup(
        asAny({ members: [member("lixo"), member("/br/ba/salvador/barra")], metadata: {} }),
      ),
    ).toEqual({ city: "Salvador", state: "BA" });
  });

  it("metadata do grupo só vale como par cidade + UF real", () => {
    expect(
      getCityStateFromGroup(asAny({ members: [], metadata: { city: " Salvador ", state: "ba" } })),
    ).toEqual({ city: "Salvador", state: "BA" });
    for (const metadata of [
      { city: { nome: "Salvador" }, state: "ba" },
      { city: "Salvador", state: "bahia" },
      { city: "Salvador", state: "xx" },
      { city: "  ", state: "ba" },
      { city: "../admin", state: "ba" },
      null,
    ]) {
      expect(getCityStateFromGroup(asAny({ members: [], metadata }))).toEqual(EMPTY);
    }
    expect(getCityStateFromGroup(asAny(null))).toEqual(EMPTY);
    expect(getCityStateFromGroup(asAny({ members: "x", metadata: null }))).toEqual(EMPTY);
  });

  it("resolved de kind desconhecido/ausente não cai no ramo de grupo", () => {
    expect(getCityStateFromResolved(asAny(null))).toEqual(EMPTY);
    expect(getCityStateFromResolved(asAny({ kind: "city", group: { members: [] } }))).toEqual(EMPTY);
    expect(getCityStateFromResolved(asAny({ kind: "location" }))).toEqual(EMPTY);
    expect(getCityStateFromResolved(asAny({ kind: "group" }))).toEqual(EMPTY);
  });

  it("formatCityState exige par válido e trimado", () => {
    expect(formatCityState({ city: " Salvador ", state: "ba" })).toBe("Salvador, BA");
    expect(formatCityState({ city: " ", state: "BA" })).toBe("");
    expect(formatCityState({ city: "Salvador", state: "SALVADOR" })).toBe("");
    expect(formatCityState(asAny(null))).toBe("");
  });
});
