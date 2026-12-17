#!/usr/bin/env node
// Runner do gate test:mvp:architecture. A lista vive no registry unico
// (tools/ci/test-selection-registry.mjs); aqui so execucao fail-closed:
// arquivo ausente ou lista curta demais reprova antes do vitest.
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { ARCHITECTURE_GATE_FILES } from "./test-selection-registry.mjs";

const ROOT = process.cwd();
for (const testFile of ARCHITECTURE_GATE_FILES) {
  const absolute = resolve(ROOT, testFile);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) {
    throw new Error(`Architecture gate file is missing: ${testFile}`);
  }
}
if (ARCHITECTURE_GATE_FILES.length < 30) {
  throw new Error(
    `Architecture gate scope unexpectedly small (${ARCHITECTURE_GATE_FILES.length} files). Refusing a weak gate.`,
  );
}
console.log(`ARCHITECTURE_GATE_SCOPE files=${ARCHITECTURE_GATE_FILES.length}`);
const vitestCli = resolve(ROOT, "node_modules", "vitest", "vitest.mjs");
if (!existsSync(vitestCli)) {
  throw new Error("Vitest CLI is missing. Run npm ci before the architecture gate.");
}
const result = spawnSync(process.execPath, [vitestCli, "--run", ...ARCHITECTURE_GATE_FILES], {
  cwd: ROOT,
  env: { ...process.env, CI: process.env.CI ?? "true" },
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
