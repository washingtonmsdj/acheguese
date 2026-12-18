import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("bundle budget release boundary", () => {
  it("runs the bundle budget gate after the production build in the canonical runner", () => {
    const runner = read("tools/release/run-vercel-production-build.mjs");

    const build = runner.indexOf('["npm", ["run", "build:vercel"]]');
    const budget = runner.indexOf(
      '["node", ["tools/release/validate-bundle-budget.mjs", "dist"]]',
    );
    const releaseIdentity = runner.indexOf(
      '["node", ["tools/release/generate-release-identity.mjs"]]',
    );

    expect(build).toBeGreaterThanOrEqual(0);
    expect(budget).toBeGreaterThan(build);
    expect(releaseIdentity).toBeGreaterThan(budget);
  });

  it("exposes the gate as an npm script for local and CI use", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts?: Record<string, string>;
    };

    expect(pkg.scripts?.["validate:bundle:budget"]).toBe(
      "node tools/release/validate-bundle-budget.mjs dist",
    );
  });

  it("keeps budgets for the initial load, named vendors and totals", () => {
    const validator = read("tools/release/validate-bundle-budget.mjs");

    for (const token of [
      "initialRawKiB",
      "initialGzipKiB",
      '"vendor-maplibre"',
      '"vendor-sentry"',
      '"vendor-sentry-replay"',
      '"vendor-charts"',
      '"vendor-router"',
      '"vendor-supabase"',
      '"vendor-motion"',
      "maxChunkRawKiB: 1100",
      "totalJsRawKiB",
      "totalJsGzipKiB",
      "totalCssRawKiB",
      "totalAssetsRawKiB",
      "totalNonAssetsRawKiB",
      "maxSingleNonAssetRawKiB",
      "nonAssetJsRawKiB",
      "nonAssetJsGzipKiB",
      "process.exit(1)",
    ]) {
      expect(validator).toContain(token);
    }
  });
});
