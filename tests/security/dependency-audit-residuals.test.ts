import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const manifest = JSON.parse(
  readFileSync(
    join(ROOT, "docs/09-reference/governance/security/DEPENDENCY_AUDIT_RESIDUALS.json"),
    "utf8",
  ),
);
const workflow = readFileSync(
  join(ROOT, ".github/workflows/security-scan.yml"),
  "utf8",
);
const validator = readFileSync(
  join(ROOT, "tools/security/validate-npm-audit-residuals.mjs"),
  "utf8",
);
const packageJson = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const exceptions = readFileSync(
  join(ROOT, "docs/09-reference/governance/security/EXCEPTIONS.md"),
  "utf8",
);
const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));

describe("dependency audit governed residuals", () => {
  it("keeps zero governed residuals after the parser, glob and minimatch fixes", () => {
    expect(manifest.schemaVersion).toBe("dependency-audit-residuals/v2");
    expect(manifest.expectedVulnerabilitySeverities).toEqual({});
    expect(manifest.residuals).toEqual([]);
    // Fixes that eliminated the former residuals, pinned so they cannot regress silently:
    // postcss-selector-parser GHSA-rj75-hqrm-r3gf (<6.1.5), glob GHSA-3g3m-2fjr-6pw4 /
    // GHSA-qxr8-q827-836c / GHSA-c6wh-w8c3-cv3g (<=14.0.5). Minimatch cleared via
    // typescript-eslint 8.75 (minimatch 11) and glob 14 (minimatch 11); the remaining
    // minimatch 3.1.5 under eslint is outside the advisory ranges.
    expect(packageJson.overrides["postcss-selector-parser"]).toBe("6.1.6");
    expect(packageJson.overrides.glob).toBe("14.0.6");
    // cross-spawn GHSA-w3gc-668g-rf8f (high, >=7.0.0 <7.1.2) under eslint.
    expect(packageJson.overrides["cross-spawn"]).toBe("7.1.2");
  });

  it("keeps the braces exception closed after the advisory was withdrawn", () => {
    // GHSA-vfj7-8cjw-p6xm was withdrawn on 2026-10-23; the exception that
    // governed it expired on 2026-10-17 and must stay closed, not reopened
    // as a stale open exception. A republication must fail the residual
    // validator first and open a new exception with its own validity.
    const section = exceptions.split("## EXC-2026-10-02-BRACES-TAILWIND3-DEV-ONLY")[1] ?? "";
    expect(section).toContain("Status: fechada");
    expect(section).toContain("Estado de encerramento: OBSOLETE_ADVISORY_WITHDRAWN");
    expect(section).not.toContain("Status: aberta");
    expect(manifest.residuals).toEqual([]);
    // braces may remain in the dev toolchain, but never in production.
    const bracesNodes = Object.entries(lock.packages ?? {}).filter(
      ([key]) => key === "node_modules/braces" || key.endsWith("/node_modules/braces"),
    );
    expect(bracesNodes.length).toBeGreaterThan(0);
    for (const [, node] of bracesNodes) {
      expect((node as { dev?: boolean }).dev).toBe(true);
    }
  });

  it("preserves a strict production audit and makes full-tree residual validation authoritative", () => {
    expect(workflow).toContain("npm audit --omit=dev --audit-level=moderate");
    expect(workflow).toContain("npm audit --audit-level=high --json > npm-audit-full.json");
    expect(workflow).toContain("validate-npm-audit-residuals.mjs npm-audit-full.json");
    expect(workflow).toContain("NPM_FULL_RESIDUAL_OUTCOME");
  });

  it("fails on advisory drift, package drift, expiry or production reachability", () => {
    expect(validator).toContain("Dependency audit finding set drifted");
    expect(validator).toContain("Dependency audit severity drifted");
    expect(validator).toContain("Residual package is not dev-only in lockfile");
    expect(validator).toContain("Expected advisory");
    expect(validator).toContain("is not present on residual root");
    expect(validator).toContain("Dependency audit residual expired");
    expect(validator).toContain("Governed residual coverage drifted");
    expect(validator).toContain("governed residuals are stale and must be removed");
  });
});
