import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSearchRequestGate } from "./searchRequestGate";

describe("createSearchRequestGate (onda 10)", () => {
  it("só a requisição mais recente é atual", () => {
    const gate = createSearchRequestGate();
    const primeira = gate.begin();
    expect(gate.isCurrent(primeira)).toBe(true);
    const segunda = gate.begin();
    expect(gate.isCurrent(primeira)).toBe(false);
    expect(gate.isCurrent(segunda)).toBe(true);
  });

  it("invalidate torna a requisição em voo obsoleta", () => {
    const gate = createSearchRequestGate();
    const token = gate.begin();
    gate.invalidate();
    expect(gate.isCurrent(token)).toBe(false);
    const proxima = gate.begin();
    expect(gate.isCurrent(proxima)).toBe(true);
  });

  it("token zero/negativo nunca é atual", () => {
    const gate = createSearchRequestGate();
    gate.begin();
    expect(gate.isCurrent(0)).toBe(false);
    expect(gate.isCurrent(-1)).toBe(false);
  });
});

describe("MapSearchControl usa o portão (onda 10)", () => {
  const source = readFileSync(
    join(
      process.cwd(),
      "src/core/maps/components/v3/controls/MapSearchControl.tsx",
    ),
    "utf8",
  );

  it("busca de geocoding só aplica resultado se o token for atual", () => {
    expect(source).toContain("createSearchRequestGate");
    expect(source).toContain("gate.begin()");
    expect(source).toContain("if (!gate.isCurrent(token)) return;");
    // Onda 279: loading virou status derivado ('loading'|'error'|'empty'|
    // 'results'); erro/resultado só aplicam após o guard de token atual —
    // comportamento provado em MapSearchControl.spec.tsx.
    expect(source).toContain("setStatus('error')");
    expect(source).not.toContain("setLoading");
  });

  it("limpar, selecionar e desmontar invalidam a busca em voo", () => {
    const invalidations = source.match(/searchGateRef\.current\?\.invalidate\(\)/g) ?? [];
    // handleChange (vazio), handleSelect, handleClear + limpeza no unmount via gate local
    expect(invalidations.length).toBeGreaterThanOrEqual(3);
    expect(source).toContain("gate?.invalidate()");
    expect(source).toContain("if (debounceRef.current) clearTimeout(debounceRef.current);");
  });
});
