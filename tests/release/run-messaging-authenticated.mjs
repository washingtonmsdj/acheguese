#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const result = spawnSync(
  npx,
  [
    "playwright",
    "test",
    "tests/e2e/messaging-authenticated.spec.ts",
    "--project=chromium",
    "--retries=0",
    ...process.argv.slice(2),
  ],
  {
    stdio: "inherit",
    shell: false,
    env: {
      ...process.env,
      E2E_RESULTS_JSON_PATH:
        process.env.E2E_RESULTS_JSON_PATH ||
        "test-results/e2e-results-messaging.json",
    },
  },
);

if (result.error) {
  console.error(
    "[messaging-authenticated] failed to start Playwright:",
    result.error,
  );
  process.exit(1);
}

process.exit(result.status ?? 1);
