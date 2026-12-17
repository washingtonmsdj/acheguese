import { describe, expect, it } from "vitest";
import {
  E2E_SKIP_BASELINES,
  baselineCandidate,
  evaluateSkipBaseline,
  skipIdentity,
} from "../e2e-skip-baseline.mjs";

const skip = (file, title) => ({ file, title, reason: "motivo qualquer" });
const ratchet = {
  workflow: "x.yml",
  step: "x",
  mode: "ratchet",
  maxSkipped: 1,
  allowedSkipped: ["a.spec.ts::conhecido"],
  measuredAt: "2026-12-17",
  source: "fixture",
};

describe("e2e skip baseline registry", () => {
  it("gate público é teto 0 e todo o resto nasce unmeasured sem número inventado", () => {
    expect(E2E_SKIP_BASELINES["ssot-public"]).toMatchObject({
      mode: "gate",
      maxSkipped: 0,
      allowedSkipped: [],
    });
    const rest = Object.entries(E2E_SKIP_BASELINES).filter(([id]) => id !== "ssot-public");
    expect(rest).toHaveLength(11);
    for (const [, entry] of rest) {
      expect(entry.mode).toBe("unmeasured");
      expect(entry.maxSkipped).toBeNull();
      expect(entry.allowedSkipped).toBeNull();
      expect(entry.measuredAt).toBeNull();
    }
  });

  it("visual tem baseline por label da matrix", () => {
    for (const label of ["mobile", "tablet", "desktop"])
      expect(E2E_SKIP_BASELINES[`visual-${label}`]).toBeDefined();
  });
});

describe("evaluateSkipBaseline", () => {
  it("unmeasured reporta sem reprovar, mesmo com skip", () => {
    const verdict = evaluateSkipBaseline(
      "ssot-account",
      E2E_SKIP_BASELINES["ssot-account"],
      [skip("a.spec.ts", "x")],
    );
    expect(verdict.ok).toBe(true);
    expect(verdict.skipped).toBe(1);
  });

  it("gate reprova qualquer skip", () => {
    const verdict = evaluateSkipBaseline("ssot-public", E2E_SKIP_BASELINES["ssot-public"], [
      skip("a.spec.ts", "x"),
    ]);
    expect(verdict.ok).toBe(false);
    expect(verdict.newIdentities).toEqual(["a.spec.ts::x"]);
    expect(verdict.overCeiling).toBe(true);
  });

  it("ratchet aceita identidade conhecida dentro do teto", () => {
    expect(evaluateSkipBaseline("j", ratchet, [skip("a.spec.ts", "conhecido")]).ok).toBe(true);
  });

  it("ratchet reprova troca silenciosa: um sai, outro entra, contagem igual", () => {
    const verdict = evaluateSkipBaseline("j", ratchet, [skip("b.spec.ts", "novo")]);
    expect(verdict.ok).toBe(false);
    expect(verdict.newIdentities).toEqual(["b.spec.ts::novo"]);
    expect(verdict.staleIdentities).toEqual(["a.spec.ts::conhecido"]);
  });

  it("ratchet reprova duplicata do mesmo título acima do teto", () => {
    const verdict = evaluateSkipBaseline("j", ratchet, [
      skip("a.spec.ts", "conhecido"),
      skip("a.spec.ts", "conhecido"),
    ]);
    expect(verdict.ok).toBe(false);
    expect(verdict.overCeiling).toBe(true);
    expect(verdict.newIdentities).toEqual([]);
  });

  it("corrigir skip permitido não reprova: só marca stale para baixar o teto", () => {
    const verdict = evaluateSkipBaseline("j", ratchet, []);
    expect(verdict.ok).toBe(true);
    expect(verdict.staleIdentities).toEqual(["a.spec.ts::conhecido"]);
  });

  it("identidade normaliza separador Windows (heavy roda em PowerShell)", () => {
    expect(skipIdentity(skip("tests\\e2e\\a.spec.ts", "x"))).toBe("tests/e2e/a.spec.ts::x");
  });
});

describe("baselineCandidate", () => {
  it("leva arquivo/título e ignores, nunca o motivo do skip", () => {
    const candidate = baselineCandidate(
      "ssot-account",
      [skip("b.spec.ts", "y"), skip("a.spec.ts", "x"), skip("a.spec.ts", "x")],
      ["mutating:z", "business-lifecycle-authenticated"],
    );
    expect(candidate).toEqual({
      job: "ssot-account",
      maxSkipped: 3,
      allowedSkipped: ["a.spec.ts::x", "b.spec.ts::y"],
      ignoredPatternIds: ["business-lifecycle-authenticated", "mutating:z"],
    });
    expect(JSON.stringify(candidate)).not.toContain("motivo");
  });
});
