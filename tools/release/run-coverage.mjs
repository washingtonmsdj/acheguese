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

const ROOT = process.cwd();

export const COVERAGE_ROOTS = [
  "src/app/config",
  "src/app/features/onboarding",
  "src/core/auth",
  "src/core/session",
  "src/core/business",
  "src/core/maps",
  "src/core/nearby",
  "src/core/search",
  "src/core/location",
  "src/core/privacy",
];

export const COVERAGE_THRESHOLDS = {
  statements: 23,
  branches: 20,
  functions: 27,
  lines: 24,
};

for (const root of COVERAGE_ROOTS) {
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
  ...COVERAGE_ROOTS,
  "--coverage",
  "--coverage.reporter=text-summary",
  "--coverage.reporter=json-summary",
  ...COVERAGE_ROOTS.map((root) => `--coverage.include=${root}/**/*.{ts,tsx}`),
  "--coverage.exclude=**/*.spec.*",
  "--coverage.exclude=**/*.test.*",
  "--coverage.exclude=**/__tests__/**",
  "--coverage.exclude=**/*.d.ts",
  ...Object.entries(COVERAGE_THRESHOLDS).map(
    ([metric, value]) => `--coverage.thresholds.${metric}=${value}`,
  ),
];

console.log(
  `COVERAGE_SCOPE roots=${COVERAGE_ROOTS.length} thresholds=${JSON.stringify(COVERAGE_THRESHOLDS)}`,
);
const result = spawnSync(process.execPath, args, {
  cwd: ROOT,
  env: { ...process.env, CI: process.env.CI ?? "true" },
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
