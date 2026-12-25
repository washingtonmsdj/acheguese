import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const VALIDATOR = path.join(ROOT, "tools/release/validate-package-lock-consistency.mjs");

function entry(version, extra = {}) {
  return {
    version,
    resolved: `https://registry.npmjs.org/pkg/-/pkg-${version}.tgz`,
    integrity: "sha512-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    ...extra,
  };
}

function baseline() {
  const manifest = {
    name: "app",
    version: "1.0.0",
    engines: { node: "24.x" },
    dependencies: { react: "^18.2.0" },
    devDependencies: { vite: "^5.0.0" },
    overrides: { "js-yaml": "4.3.2" },
  };
  const lock = {
    name: "app",
    version: "1.0.0",
    lockfileVersion: 3,
    requires: true,
    packages: {
      "": {
        name: "app",
        version: "1.0.0",
        engines: { node: "24.x" },
        dependencies: { react: "^18.2.0" },
        devDependencies: { vite: "^5.0.0" },
      },
      "node_modules/react": entry("18.3.1", { dependencies: { loose: "^1.0.0" } }),
      "node_modules/loose": entry("1.4.0"),
      "node_modules/vite": entry("5.4.0", { dev: true }),
      "node_modules/js-yaml": entry("4.3.2"),
    },
  };
  return { manifest, lock };
}

function runValidator(mutate) {
  const { manifest, lock } = baseline();
  mutate?.(manifest, lock);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acheg-lock-"));
  try {
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, "package-lock.json"), JSON.stringify(lock));
    const result = spawnSync(process.execPath, [VALIDATOR], { cwd: dir, encoding: "utf8" });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("validate-package-lock-consistency", () => {
  it("passes the aligned baseline (positive control)", () => {
    const { status, output } = runValidator();
    expect(status).toBe(0);
    expect(output).toContain("PASS:");
  });

  it("fails when a direct dependency entry is deleted from the lock tree", () => {
    const { status, output } = runValidator((_m, lock) => {
      delete lock.packages["node_modules/react"];
    });
    expect(status).toBe(1);
    expect(output).toContain("node_modules/react");
  });

  it("fails when the locked version does not satisfy the direct spec", () => {
    const { status, output } = runValidator((_m, lock) => {
      lock.packages["node_modules/react"] = entry("17.0.2");
    });
    expect(status).toBe(1);
    expect(output).toContain("não satisfaz");
  });

  it("fails when a transitive dependency cannot resolve in the lock tree", () => {
    const { status, output } = runValidator((_m, lock) => {
      delete lock.packages["node_modules/loose"];
    });
    expect(status).toBe(1);
    expect(output).toContain("loose");
  });

  it("fails when the locked tree violates an override or the override is stale", () => {
    const violated = runValidator((_m, lock) => {
      lock.packages["node_modules/js-yaml"] = entry("3.14.1");
    });
    expect(violated.status).toBe(1);
    expect(violated.output).toContain("overrides.js-yaml");

    const stale = runValidator((_m, lock) => {
      delete lock.packages["node_modules/js-yaml"];
    });
    expect(stale.status).toBe(1);
    expect(stale.output).toContain("override obsoleto");
  });

  it("fails on top-level lock identity and engines divergence", () => {
    const { status, output } = runValidator((_m, lock) => {
      lock.name = "outro";
      lock.version = "9.9.9";
      lock.packages[""].engines = { node: "18.x" };
    });
    expect(status).toBe(1);
    expect(output).toContain("name diverge");
    expect(output).toContain("engines.node diverge");
  });

  it("fails closed on malformed sections and missing identity instead of comparing nothing", () => {
    const malformed = runValidator((manifest, lock) => {
      manifest.dependencies = "react";
      lock.packages[""].dependencies = "react";
      delete lock.packages["node_modules/react"];
    });
    expect(malformed.status).toBe(1);
    expect(malformed.output).toContain("deve ser um objeto de specs");

    const anonymous = runValidator((manifest, lock) => {
      delete manifest.name;
      delete manifest.version;
      delete lock.name;
      delete lock.version;
      delete lock.packages[""].name;
      delete lock.packages[""].version;
    });
    expect(anonymous.status).toBe(1);
    expect(anonymous.output).toContain("deve ser string não vazia");
  });

  it("fails when zero dependencies are compared", () => {
    const { status, output } = runValidator((manifest, lock) => {
      delete manifest.dependencies;
      delete manifest.devDependencies;
      delete manifest.overrides;
      delete lock.packages[""].dependencies;
      delete lock.packages[""].devDependencies;
    });
    expect(status).toBe(1);
    expect(output).toContain("nenhuma dependência foi comparada");
  });

  it("fails when a locked entry loses resolved/integrity", () => {
    const { status, output } = runValidator((_m, lock) => {
      delete lock.packages["node_modules/react"].resolved;
      delete lock.packages["node_modules/react"].integrity;
    });
    expect(status).toBe(1);
    expect(output).toContain("resolved deve ser uma URL https");
    expect(output).toContain("integrity ausente");
  });
});
