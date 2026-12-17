#!/usr/bin/env node

import { existsSync, readdirSync, statSync } from "node:fs";
import { resolve, relative } from "node:path";
import { spawnSync } from "node:child_process";
import {
  ACTIVE_OWNER_ROOTS,
  EXPLICIT_MVP_CONTRACTS,
} from "../ci/test-selection-registry.mjs";

const ROOT = process.cwd();
const TEST_FILE_RE = /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/;


function normalize(path) {
  return path.replace(/\\/g, "/");
}

function collectTests(relativeRoot) {
  const absoluteRoot = resolve(ROOT, relativeRoot);
  if (!existsSync(absoluteRoot)) {
    throw new Error(`Active MVP test root is missing: ${relativeRoot}`);
  }

  const discovered = [];
  const stack = [absoluteRoot];

  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const absolute = resolve(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(absolute);
        continue;
      }
      if (entry.isFile() && TEST_FILE_RE.test(entry.name)) {
        discovered.push(normalize(relative(ROOT, absolute)));
      }
    }
  }

  return discovered;
}

const testFiles = new Set();
for (const root of ACTIVE_OWNER_ROOTS) {
  for (const testFile of collectTests(root)) {
    testFiles.add(testFile);
  }
}

for (const testFile of EXPLICIT_MVP_CONTRACTS) {
  const absolute = resolve(ROOT, testFile);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) {
    throw new Error(`Explicit MVP contract is missing: ${testFile}`);
  }
  testFiles.add(testFile);
}

const orderedTests = [...testFiles].sort();
if (orderedTests.length < 30) {
  throw new Error(
    `MVP unit scope unexpectedly small (${orderedTests.length} tests files). Refusing a weak release gate.`,
  );
}

console.log(`MVP_UNIT_SCOPE files=${orderedTests.length}`);
for (const testFile of orderedTests) {
  console.log(` - ${testFile}`);
}

const vitestCli = resolve(ROOT, "node_modules", "vitest", "vitest.mjs");
if (!existsSync(vitestCli)) {
  throw new Error("Vitest CLI is missing. Run npm ci before the MVP unit gate.");
}

const result = spawnSync(
  process.execPath,
  [vitestCli, "--run", ...orderedTests],
  {
    cwd: ROOT,
    env: { ...process.env, CI: process.env.CI ?? "true" },
    stdio: "inherit",
  },
);

if (result.error) throw result.error;
process.exit(result.status ?? 1);
