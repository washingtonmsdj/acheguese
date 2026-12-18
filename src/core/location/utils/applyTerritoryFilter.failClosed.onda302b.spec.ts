import { describe, expect, it, vi } from "vitest";

import { applyTerritoryFilter } from "./applyTerritoryFilter";
import type { TerritoryFilter } from "../types";

function fakeQuery() {
  const query = {
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
  };
  return query;
}

describe("applyTerritoryFilter fail-closed (onda 302B)", () => {
  it("aplica location válido e group válido (deduplicado)", () => {
    const q1 = fakeQuery();
    expect(
      applyTerritoryFilter(q1, { scope: "location", location_id: "loc-1" }),
    ).toBe(q1);
    expect(q1.eq).toHaveBeenCalledWith("location_id", "loc-1");

    const q2 = fakeQuery();
    applyTerritoryFilter(q2, {
      scope: "group",
      location_ids: ["loc-1", "loc-2", "loc-1"],
    });
    expect(q2.in).toHaveBeenCalledWith("location_id", ["loc-1", "loc-2"]);
  });

  it("scope none explícito não filtra", () => {
    const q = fakeQuery();
    expect(applyTerritoryFilter(q, { scope: "none" })).toBe(q);
    expect(q.eq).not.toHaveBeenCalled();
    expect(q.in).not.toHaveBeenCalled();
  });

  it.each([
    ["location vazio", { scope: "location", location_id: "" }],
    ["location só espaços", { scope: "location", location_id: "   " }],
    ["group vazio", { scope: "group", location_ids: [] }],
    ["group com id vazio", { scope: "group", location_ids: ["loc-1", ""] }],
    ["group não-array", { scope: "group", location_ids: "loc-1" }],
    ["scope desconhecido", { scope: "city", location_id: "loc-1" }],
    ["filtro nulo", null],
    ["filtro sem scope", { location_id: "loc-1" }],
  ])("rejeita %s sem tocar a query (nunca sem filtro)", (_label, filter) => {
    const q = fakeQuery();
    expect(() =>
      applyTerritoryFilter(q, filter as unknown as TerritoryFilter),
    ).toThrow(/filtro territorial inválido/i);
    expect(q.eq).not.toHaveBeenCalled();
    expect(q.in).not.toHaveBeenCalled();
  });
});
