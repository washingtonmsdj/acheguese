import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

describe("dependency audit residual validator CLI (fail-closed)", () => {
  const cleanAudit = {
    auditReportVersion: 2,
    vulnerabilities: {},
    metadata: {
      vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
      dependencies: { prod: 1, dev: 1, optional: 0, peer: 0, peerOptional: 0, total: 2 },
    },
  };
  const emptyResiduals = {
    schemaVersion: "dependency-audit-residuals/v2",
    expectedVulnerabilitySeverities: {},
    residuals: [],
  };
  const devLock = {
    name: "fixture",
    version: "0.0.0",
    lockfileVersion: 3,
    packages: {
      "": { name: "fixture", version: "0.0.0" },
      "node_modules/devpkg": { version: "1.0.0", dev: true },
    },
  };

  function runValidator(audit: unknown, residualsDoc: unknown = emptyResiduals) {
    const dir = mkdtempSync(join(tmpdir(), "audit-residuals-"));
    mkdirSync(join(dir, "docs/09-reference/governance/security"), { recursive: true });
    writeFileSync(
      join(dir, "docs/09-reference/governance/security/DEPENDENCY_AUDIT_RESIDUALS.json"),
      JSON.stringify(residualsDoc),
    );
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify(devLock));
    writeFileSync(join(dir, "audit.json"), JSON.stringify(audit));
    const result = spawnSync(
      process.execPath,
      [join(ROOT, "tools/security/validate-npm-audit-residuals.mjs"), "audit.json"],
      { cwd: dir, encoding: "utf8" },
    );
    return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
  }

  function governedFixture(overrides: Record<string, unknown> = {}) {
    const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const audit = {
      auditReportVersion: 2,
      vulnerabilities: {
        devpkg: {
          name: "devpkg",
          severity: "high",
          via: [{ url: "https://github.com/advisories/GHSA-abcd-1234-wxyz" }],
          fixAvailable: { name: "devpkg", version: "2.0.0", isSemVerMajor: true },
        },
      },
      metadata: {
        vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 },
      },
    };
    const doc = {
      schemaVersion: "dependency-audit-residuals/v2",
      expectedVulnerabilitySeverities: { devpkg: "high" },
      residuals: [
        {
          id: "RES-FIXTURE",
          validUntil,
          scope: "development-only",
          productionAuditMustPass: true,
          breakingFixRequired: true,
          package: "devpkg",
          advisory: "GHSA-abcd-1234-wxyz",
          severity: "high",
          installedVersions: ["1.0.0"],
          affectedPackages: ["devpkg"],
          ...overrides,
        },
      ],
    };
    return { audit, doc };
  }

  it("accepts a real clean auditReportVersion 2 report", () => {
    const { status, output } = runValidator(cleanAudit);
    expect(status, output).toBe(0);
    expect(output).toContain("clean");
  });

  it("rejects an npm audit error document instead of calling it clean", () => {
    const { status, output } = runValidator({
      error: { code: "ENOLOCK", summary: "This command requires an existing lockfile" },
    });
    expect(status, output).not.toBe(0);
    expect(output).toMatch(/not a successful audit/i);
  });

  it("rejects a report without auditReportVersion/vulnerabilities/metadata", () => {
    const { status, output } = runValidator({});
    expect(status, output).not.toBe(0);
    expect(output).toMatch(/not a successful audit/i);
  });

  it("rejects metadata claiming findings the vulnerabilities map hides", () => {
    const { status, output } = runValidator({
      auditReportVersion: 2,
      vulnerabilities: {},
      metadata: {
        vulnerabilities: { info: 0, low: 0, moderate: 2, high: 1, critical: 0, total: 3 },
      },
    });
    expect(status, output).not.toBe(0);
    expect(output).toMatch(/metadata/i);
  });

  it("rejects per-severity metadata drift against the findings map", () => {
    const { audit, doc } = governedFixture();
    audit.metadata.vulnerabilities = {
      info: 0, low: 0, moderate: 1, high: 0, critical: 0, total: 1,
    };
    const { status, output } = runValidator(audit, doc);
    expect(status, output).not.toBe(0);
    expect(output).toMatch(/metadata/i);
  });

  it("rejects a residuals document whose residuals field is not an array", () => {
    const { status, output } = runValidator(cleanAudit, {
      ...emptyResiduals,
      residuals: { hidden: true },
    });
    expect(status, output).not.toBe(0);
    expect(output).toMatch(/residuals must be an array/i);
  });

  it("accepts an exactly governed dev-only residual (positive control)", () => {
    const { audit, doc } = governedFixture();
    const { status, output } = runValidator(audit, doc);
    expect(status, output).toBe(0);
    expect(output).toContain("exactly matches 1");
  });

  it("rejects a non-date validUntil that string comparison would never expire", () => {
    const { audit, doc } = governedFixture({ validUntil: "9999-99-99" });
    const { status, output } = runValidator(audit, doc);
    expect(status, output).not.toBe(0);
    expect(output).toMatch(/validUntil/i);
  });

  it("rejects a substring advisory that matches any GHSA url", () => {
    const { audit, doc } = governedFixture({ advisory: "GHSA" });
    const { status, output } = runValidator(audit, doc);
    expect(status, output).not.toBe(0);
    expect(output).toMatch(/advisory/i);
  });
});
