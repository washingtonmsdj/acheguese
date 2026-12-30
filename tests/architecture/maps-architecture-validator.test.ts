import { describe, expect, it } from "vitest";
import {
  buildMapsLintArgs,
  evaluateFixtureReport,
  isVitestSummaryPassing,
  MAPS_LINT_TARGETS,
  parseVitestTestSummary,
} from "../../tools/architecture/validate-maps-architecture.mjs";

describe("validate-maps-architecture fail-closed", () => {
  it("lint reprova warning e cobre todas as extensões executáveis", () => {
    const args = buildMapsLintArgs("eslint.js");
    expect(args).toContain("--max-warnings=0");
    expect(args).not.toContain("--ext");
    for (const target of MAPS_LINT_TARGETS) {
      for (const ext of ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs"]) {
        expect(target).toContain(ext);
      }
    }
    expect(MAPS_LINT_TARGETS).toHaveLength(2);
  });

  it("resumo vitest: só passa com >0 testes e todos passando", () => {
    const ok = parseVitestTestSummary(" Test Files  2 passed (2)\n      Tests  12 passed (12)\n");
    expect(ok).toEqual({ passed: 12, failed: 0, skipped: 0, todo: 0, total: 12 });
    expect(isVitestSummaryPassing(ok)).toBe(true);

    // Verde falso do gate anterior: exit 0 com skipped/todo passava.
    for (const output of [
      "      Tests  3 passed | 2 skipped (5)\n",
      "      Tests  3 passed | 1 todo (4)\n",
      "      Tests  1 failed | 2 passed (3)\n",
      "      Tests  0 passed (0)\n",
      "sem resumo nenhum\n",
      "      Tests  3 passed (5)\n", // inconsistente: soma != total
      "      Tests  3 passed | 2 skipped (4)\n",
    ]) {
      expect(isVitestSummaryPassing(parseVitestTestSummary(output))).toBe(false);
    }
    expect(parseVitestTestSummary(undefined)).toBeNull();
    expect(isVitestSummaryPassing(null)).toBe(false);
  });

  it("resumo vitest com ANSI e múltiplas linhas usa a última linha Tests", () => {
    const output =
      "\u001b[32m      Tests  1 passed (1)\u001b[39m\n      Tests  4 passed (4)\n";
    expect(parseVitestTestSummary(output)?.total).toBe(4);
  });

  it("fixture: só detecta com severity 2 e sem erro fatal", () => {
    const rule = "maps/no-direct-provider-import";
    expect(
      evaluateFixtureReport(
        [{ messages: [{ ruleId: rule, severity: 2, message: "x" }] }],
        rule,
      ).detected,
    ).toBe(true);
    // Warning não prova o gate (regra rebaixada passaria despercebida).
    expect(
      evaluateFixtureReport(
        [{ messages: [{ ruleId: rule, severity: 1, message: "x" }] }],
        rule,
      ).detected,
    ).toBe(false);
    // Erro fatal de parse/config não é detecção da regra.
    expect(
      evaluateFixtureReport(
        [
          {
            messages: [
              { ruleId: rule, severity: 2, message: "x" },
              { ruleId: null, severity: 2, fatal: true, message: "parse" },
            ],
          },
        ],
        rule,
      ).detected,
    ).toBe(false);
    expect(evaluateFixtureReport([], rule).detected).toBe(false);
    expect(evaluateFixtureReport(null, rule).detected).toBe(false);
    expect(evaluateFixtureReport([{ messages: [] }], rule).detected).toBe(false);
  });
});
