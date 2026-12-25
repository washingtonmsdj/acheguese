import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  validateWorkflowDirectory,
  validateWorkflowPermissions,
} from "../../tools/security/validate-workflow-permissions.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const workflowsDir = join(repoRoot, ".github", "workflows");

const base = (permissionsBlock: string) =>
  [
    "name: Example",
    "",
    "on:",
    "  pull_request:",
    "",
    permissionsBlock,
    "jobs:",
    "  check:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v6",
    "",
  ].join("\n");

describe("workflow permissions guard (least privilege)", () => {
  it("every real workflow declares explicit top-level permissions", () => {
    const { files, errors } = validateWorkflowDirectory(workflowsDir);
    expect(files.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  it("workflows hardened in this lane are contents:read only", () => {
    for (const fileName of [
      "auth-concept-regression.yml",
      "dependency-lock-preflight.yml",
      "security-check.yml",
      "security-scan.yml",
      "ssot-enforcement.yml",
      "ssot-tests.yml",
      "visual-regression-onboarding.yml",
    ]) {
      const source = readFileSync(join(workflowsDir, fileName), "utf8");
      expect(source, fileName).toMatch(
        /^permissions:\n {2}contents: read$/m,
      );
      expect(
        validateWorkflowPermissions(fileName, source),
        fileName,
      ).toEqual([]);
    }
  });

  it("rejects a workflow without top-level permissions", () => {
    const errors = validateWorkflowPermissions("example.yml", base(""));
    expect(errors.join("\n")).toContain("missing explicit top-level permissions");
  });

  it("rejects inline write-all / read-all", () => {
    for (const value of ["write-all", "read-all"]) {
      const errors = validateWorkflowPermissions(
        "example.yml",
        base(`permissions: ${value}\n`),
      );
      expect(errors.join("\n")).toContain("inline top-level permissions");
    }
  });

  it("rejects unjustified write grants and unknown permissions", () => {
    const errors = validateWorkflowPermissions(
      "example.yml",
      base("permissions:\n  contents: write\n  bogus-scope: read\n"),
    );
    expect(errors.join("\n")).toContain('"contents: write" is not in the justified allowlist');
    expect(errors.join("\n")).toContain('unknown permission "bogus-scope"');
  });

  it("rejects duplicate top-level keys and tabs", () => {
    const duplicated = base("permissions:\n  contents: read\n").replace(
      "jobs:",
      "permissions:\n  contents: read\n\njobs:",
    );
    expect(
      validateWorkflowPermissions("example.yml", duplicated).join("\n"),
    ).toContain('duplicate top-level key "permissions"');
    expect(
      validateWorkflowPermissions(
        "example.yml",
        base("permissions:\n\tcontents: read\n"),
      ).join("\n"),
    ).toContain("tab character");
  });

  it("job-level write stays scoped: id-token only where allowlisted, contents restated", () => {
    const jobBlock = [
      "    permissions:",
      "      contents: read",
      "      id-token: write",
    ].join("\n");
    const withJob = base("permissions:\n  contents: read\n").replace(
      "    runs-on: ubuntu-latest",
      `${jobBlock}\n    runs-on: ubuntu-latest`,
    );
    expect(validateWorkflowPermissions("ssot-tests.yml", withJob)).toEqual([]);
    expect(
      validateWorkflowPermissions("example.yml", withJob).join("\n"),
    ).toContain('job-level "id-token: write" is not in the justified allowlist');

    const withoutContents = withJob.replace("      contents: read\n", "");
    expect(
      validateWorkflowPermissions("ssot-tests.yml", withoutContents).join("\n"),
    ).toContain('must restate "contents"');
  });
});
