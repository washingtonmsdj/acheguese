import { describe, expect, it } from "vitest";
import { countBusLinesByHood, filterBusLines, filterBusLinesByHood, groupBusLinesByHood, parseBusHood, parsePlaceType } from "../nordeste/directoryUtils";
import { BUS_LINES } from "../nordeste/territoryContent";

describe("mobilidade pública: busca de linhas", () => {
  it("sem busca devolve todas as linhas verificadas", () => {
    expect(filterBusLines(BUS_LINES, "")).toHaveLength(BUS_LINES.length);
    expect(BUS_LINES.length).toBeGreaterThan(0);
  });

  it("busca por código e por destino sem acento", () => {
    expect(filterBusLines(BUS_LINES, "0140").some((l) => l.code === "0140")).toBe(true);
    expect(filterBusLines(BUS_LINES, "lapa").length).toBeGreaterThan(0);
  });

  it("vários termos exigem todos (lapa + nordeste)", () => {
    const both = filterBusLines(BUS_LINES, "lapa nordeste");
    const onlyLapa = filterBusLines(BUS_LINES, "lapa");
    expect(both.length).toBeGreaterThan(0);
    expect(both.length).toBeLessThanOrEqual(onlyLapa.length);
    expect(both.every((l) => /lapa/i.test(l.route))).toBe(true);
  });

  it("termo inexistente não inventa linha", () => {
    expect(filterBusLines(BUS_LINES, "xyz-inexistente")).toEqual([]);
  });

  it("deep-link ?tipo= só aceita tipo válido", () => {
    expect(parsePlaceType("transporte")).toBe("transporte");
    expect(parsePlaceType("corrida")).toBe("saude");
    expect(parsePlaceType(null)).toBe("saude");
  });

  it("chip de bairro filtra sem inventar e deep-link invalido cai em todos", () => {
    const hood = BUS_LINES[0].hood;
    const filtered = filterBusLinesByHood(BUS_LINES, hood);
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((l) => l.hood === hood)).toBe(true);
    expect(filterBusLinesByHood(BUS_LINES, "todos")).toHaveLength(BUS_LINES.length);
    expect(parseBusHood(hood)).toBe(hood);
    expect(parseBusHood("bairro-inexistente")).toBe("todos");
    expect(parseBusHood(null)).toBe("todos");
    const both = filterBusLinesByHood(filterBusLines(BUS_LINES, "lapa"), hood);
    expect(both.every((l) => l.hood === hood && /lapa/i.test(l.route))).toBe(true);
  });

  it("groupBusLinesByHood agrupa por bairro sem perder nem inventar linha", () => {
    const groups = groupBusLinesByHood(BUS_LINES);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.reduce((n, g) => n + g.lines.length, 0)).toBe(BUS_LINES.length);
    for (const g of groups) {
      expect(g.label.length).toBeGreaterThan(0);
      expect(g.lines.every((l) => l.hood === g.hood)).toBe(true);
    }
    const lapa = groupBusLinesByHood(filterBusLines(BUS_LINES, "lapa"));
    expect(lapa.reduce((n, g) => n + g.lines.length, 0)).toBe(filterBusLines(BUS_LINES, "lapa").length);
    for (const g of groups) {
      const codes = g.lines.map((l) => l.code);
      expect(codes).toEqual([...codes].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })));
    }
    expect(groupBusLinesByHood([])).toEqual([]);
  });

  it("contagem dos chips mostra 0 no bairro sem linha na busca", () => {
    const counts = countBusLinesByHood(filterBusLines(BUS_LINES, "xyz-inexistente"));
    expect(counts.todos).toBe(0);
    for (const hood of new Set(BUS_LINES.map((l) => l.hood))) expect(counts[hood]).toBe(0);
    const all = countBusLinesByHood(BUS_LINES);
    expect(all.todos).toBe(BUS_LINES.length);
    expect(Object.entries(all).filter(([k]) => k !== "todos").reduce((n, [, v]) => n + (v ?? 0), 0)).toBe(BUS_LINES.length);
  });
});
