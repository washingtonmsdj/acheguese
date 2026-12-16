import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("MVP external dependency documentation", () => {
  it("represents reopened infrastructure gates and the Business P0 without a false READY", () => {
    const execution = readFileSync(
      "docs/08-roadmap/EXECUCAO_MAIN_ONLY.md",
      "utf8",
    );
    const nextSteps = readFileSync(
      "docs/08-roadmap/NEXT-STEPS.md",
      "utf8",
    );

    for (const content of [execution, nextSteps]) {
      expect(content).toContain("#305");
      expect(content).toContain("#445");
      expect(content).toContain("#649");
      expect(content).not.toMatch(/não há blocker externo ativo/i);
      expect(content).not.toMatch(/\b[0-9a-f]{40}\b/i);
    }

    expect(execution).toContain("## Blockers ativos de infraestrutura");
    expect(execution).toContain("### #305 — Supabase / PostgREST territorial");
    expect(execution).toContain("### #445 — Vercel / identidade de release");
    expect(execution).toContain("### #649 — Business / Endereço e idempotência");
    expect(execution).toContain("MVP NÃO HOMOLOGADO");
    // #445 fechou em 13/11/2026; os blockers abertos sao #305 e #660,
    // e #649 aguarda implantacao/certificacao do broker ja integrado.
    expect(nextSteps).toContain("**#305 e #660 estão abertos**");
    expect(nextSteps).toMatch(
      /implantar e certificar[^\n]*broker SQL\/Address \(#649\)/,
    );
    expect(nextSteps).not.toContain("**#305 e #445 estão abertos**");
  });

  it("preserves release identity semantics while gates are open", () => {
    const execution = readFileSync(
      "docs/08-roadmap/EXECUCAO_MAIN_ONLY.md",
      "utf8",
    );
    const nextSteps = readFileSync(
      "docs/08-roadmap/NEXT-STEPS.md",
      "utf8",
    );

    expect(execution).toContain("`exact/equivalent`");
    expect(execution).toContain("Ignored Build Step");
    expect(execution).toContain("deployment `READY` + smoke");
    expect(execution).toContain("regressão crítica reabre o gate");
    // Fingerprint/skippable vivem hoje no NEXT-STEPS, com a mesma regra:
    // documento critico de governanca exige nova prova de release.
    expect(nextSteps).toContain("equivalência de fingerprint");
    expect(nextSteps).toContain(
      "somente paths explicitamente classificados como skippable",
    );
    expect(nextSteps).toContain(
      "como `EXECUCAO_MAIN_ONLY.md`, exigem nova prova de release",
    );
  });
});
