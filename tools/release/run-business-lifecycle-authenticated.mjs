#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const result = spawnSync(
  npx,
  [
    "playwright",
    "test",
    "tests/e2e/business-lifecycle-authenticated.spec.ts",
    "--project=chromium",
    "--retries=0",
    // outputDir proprio: o Playwright limpa o outputDir a cada run e o
    // padrao apagaria test-results/e2e-results.json do account (cadeia
    // composta), quebrando o e2e-skip-summary ssot-account.
    "--output=test-results-business",
    ...process.argv.slice(2),
  ],
  {
    stdio: "inherit",
    shell: false,
    env: {
      ...process.env,
      E2E_BUSINESS_LIFECYCLE_AUTHENTICATED: "true",
      // JSON proprio: nao sobrescreve o do account na cadeia composta.
      E2E_RESULTS_JSON_PATH:
        process.env.E2E_RESULTS_JSON_PATH ||
        "test-results/e2e-results-business.json",
    },
  },
);

if (result.error) {
  console.error(
    "[business-lifecycle-authenticated] failed to start Playwright:",
    result.error,
  );
  process.exit(1);
}

process.exit(result.status ?? 1);
