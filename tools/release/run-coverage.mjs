#!/usr/bin/env node
// Coverage real sobre a seleção unitária pura dos roots ativos do MVP.
// Medido em 2026-12-14 (82 arquivos, 522 testes): statements 24.52,
// branches 21.27, functions 28.31, lines 25.53. Os pisos abaixo ficam
// ~1.5pt abaixo do medido: regressão reprova, ruído não. Subir piso
// exige nova medição registrada aqui — nunca voltar aos 80% fictícios
// que o vitest.config declarava sem nenhum script executar.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { ACTIVE_OWNER_ROOTS } from "../ci/test-selection-registry.mjs";

const ROOT = process.cwd();

export const COVERAGE_ROOTS = ACTIVE_OWNER_ROOTS; // SSOT: test-selection-registry.mjs

export const COVERAGE_THRESHOLDS = {
  statements: 23,
  branches: 20,
  functions: 27,
  lines: 24,
};

// Fase 0 (onda 12/13 QA): medir modules/business sem gatear.
// COVERAGE_MEASURE_BUSINESS=1 soma gastronomy+education (fatias com teste:
// 231 fontes/78 testes) e zera thresholds; baseline registrada no PR que
// ligar a fase 1. Núcleo de gestão (company/dashboard/components/hooks/
// pages/services: 98 fontes/3 testes) fica fora até ter amostra de testes.
const MEASURE_BUSINESS = process.env.COVERAGE_MEASURE_BUSINESS === "1";
const MEASURE_ROOTS = MEASURE_BUSINESS
  ? ["src/modules/business/gastronomy", "src/modules/business/education"]
  : [];
const EFFECTIVE_ROOTS = [...COVERAGE_ROOTS, ...MEASURE_ROOTS];
const EFFECTIVE_THRESHOLDS = MEASURE_BUSINESS
  ? { statements: 0, branches: 0, functions: 0, lines: 0 }
  : COVERAGE_THRESHOLDS;

for (const root of EFFECTIVE_ROOTS) {
  if (!existsSync(resolve(ROOT, root))) {
    throw new Error(`Coverage root is missing: ${root}`);
  }
}

const vitestCli = resolve(ROOT, "node_modules", "vitest", "vitest.mjs");
if (!existsSync(vitestCli)) {
  throw new Error("Vitest CLI is missing. Run npm ci before coverage.");
}

const args = [
  vitestCli,
  "--run",
  ...EFFECTIVE_ROOTS,
  "--coverage",
  "--coverage.reporter=text-summary",
  "--coverage.reporter=json-summary",
  ...EFFECTIVE_ROOTS.map((root) => `--coverage.include=${root}/**/*.{ts,tsx}`),
  "--coverage.exclude=**/*.spec.*",
  "--coverage.exclude=**/*.test.*",
  "--coverage.exclude=**/__tests__/**",
  "--coverage.exclude=**/*.d.ts",
  ...Object.entries(EFFECTIVE_THRESHOLDS).map(
    ([metric, value]) => `--coverage.thresholds.${metric}=${value}`,
  ),
];

console.log(
  `COVERAGE_SCOPE roots=${EFFECTIVE_ROOTS.length} measureBusiness=${MEASURE_BUSINESS} thresholds=${JSON.stringify(EFFECTIVE_THRESHOLDS)}`,
);
const result = spawnSync(process.execPath, args, {
  cwd: ROOT,
  env: { ...process.env, CI: process.env.CI ?? "true" },
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
