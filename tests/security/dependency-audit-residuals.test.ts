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

describe("dependency audit governed residuals", () => {
  it("keeps the exceptions exact, temporary and dev-only", () => {
    expect(manifest.schemaVersion).toBe("dependency-audit-residuals/v2");
    expect(manifest.expectedVulnerabilitySeverities).toEqual({
      "@sentry/bundler-plugins": "moderate",
      "@sentry/vite-plugin": "moderate",
      "@typescript-eslint/eslint-plugin": "moderate",
      "@typescript-eslint/parser": "moderate",
      "@typescript-eslint/type-utils": "moderate",
      "@typescript-eslint/typescript-estree": "moderate",
      "@typescript-eslint/utils": "moderate",
      glob: "moderate",
      minimatch: "moderate",
      "typescript-eslint": "moderate",
    });
    expect(manifest.residuals).toHaveLength(2);
    expect(manifest.residuals[0]).toMatchObject({
      id: "EXC-2026-11-13-SENTRY-GLOB-DEV-ONLY",
      package: "glob",
      installedVersions: ["13.0.6"],
      advisory: "GHSA-3g3m-2fjr-6pw4",
      severity: "moderate",
      scope: "development-only",
      productionAuditMustPass: true,
      breakingFixRequired: true,
      validUntil: "2027-01-11",
    });
    expect(manifest.residuals[1]).toMatchObject({
      id: "EXC-2026-11-13-TYPESCRIPT-ESLINT-MINIMATCH-DEV-ONLY",
      package: "minimatch",
      installedVersions: ["10.2.4", "10.2.6", "3.1.5"],
      advisory: "GHSA-g3hv-75wg-m249",
      severity: "moderate",
      scope: "development-only",
      productionAuditMustPass: true,
      breakingFixRequired: true,
      validUntil: "2027-01-11",
    });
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
  });
});
