import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  isSkippableVercelPath,
  previousCommitFetchArgs,
  shouldSkipAutomaticBranchBuild,
  shouldSkipVercelBuild,
} from "../../tools/release/vercel-ignore-build.mjs";

const ROOT = process.cwd();

describe("Vercel ignored build step", () => {
  it("disables automatic Vercel deployments for every non-main branch, including slash-named branches", () => {
    const config = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));

    expect(config.git?.deploymentEnabled).toEqual({
      "**": false,
      main: true,
    });
    expect(config.ignoreCommand).toBe(
      "node tools/release/vercel-ignore-build.mjs",
    );
    expect(config.installCommand).toBe(
      "node tools/release/validate-package-lock-consistency.mjs && npm ci",
    );
    expect(config.buildCommand).toBe(
      "node tools/release/run-vercel-production-build.mjs",
    );
  });

  it("keeps the generator aligned with deployment and install guards", () => {
    const generator = readFileSync(
      join(ROOT, "tools/security/generate-vercel-config.ts"),
      "utf8",
    );

    expect(generator).toContain("deploymentEnabled");
    expect(generator).toContain('"**": false');
    expect(generator).toContain("main: true");
    expect(generator).toContain(
      '"node tools/release/vercel-ignore-build.mjs"',
    );
    expect(generator).toContain(
      '"node tools/release/validate-package-lock-consistency.mjs && npm ci"',
    );
  });

  it("does not explicitly remove git metadata before the ignored build step", () => {
    const ignoreRules = readFileSync(join(ROOT, ".vercelignore"), "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));

    expect(ignoreRules).not.toContain(".git");
  });

  it("skips automatic Vercel builds for non-main Git refs", () => {
    expect(shouldSkipAutomaticBranchBuild("feature/example")).toBe(true);
    expect(shouldSkipAutomaticBranchBuild("fix/security")).toBe(true);
    expect(shouldSkipAutomaticBranchBuild("main")).toBe(false);
    expect(shouldSkipAutomaticBranchBuild("")).toBe(false);
    expect(shouldSkipAutomaticBranchBuild(undefined)).toBe(false);
  });

  it("skips only known non-deploy paths on the production branch", () => {
    const skippable = [
      "docs/10-archive/architecture-checkpoints/G5_LIVE_REVALIDATION_2026-08-30.md",
      ".github/workflows/ssot-tests.yml",
      "tests/security/example.test.ts",
      "tests/release/run-messaging-authenticated.mjs",
      "tools/release/preflight-authenticated-e2e-broker.ts",
      "tools/release/preflight-production-territorial-data-plane.ts",
      "tools/release/run-business-lifecycle-authenticated.mjs",
      "tools/release/run-education-lifecycle-authenticated.mjs",
      "tools/release/run-mvp-regression-tests.mjs",
      "tools/release/run-mvp-unit-tests.mjs",
      "e2e/example.spec.ts",
    ];

    for (const path of skippable) {
      expect(isSkippableVercelPath(path), path).toBe(true);
    }
    expect(shouldSkipVercelBuild(skippable)).toBe(true);
  });

  it("forces a build for runtime, build, migrations, Supabase runtime, and critical governance inputs", () => {
    const buildRequired = [
      "src/main.tsx",
      "api/example.ts",
      "public/manifest.json",
      "tools/release/run-vercel-production-build.mjs",
      "tools/release/release-identity.mjs",
      "tools/release/wait-for-production-release.mjs",
      "tools/release/vercel-ignore-build.mjs",
      "tools/release/generate-release-identity.mjs",
      "tools/release/generate-sitemap.ts",
      "tools/release/validate-production-sitemap.mjs",
      "tools/release/non-indexable-routes.mjs",
      "tools/release/generate-robots.mjs",
      "tools/release/validate-vercel-build-inputs.mjs",
      "supabase/migrations/20260831040000_example.sql",
      "supabase/functions/health-check/index.ts",
      "supabase/config.toml",
      "package.json",
      "package-lock.json",
      "vercel.json",
      ".vercelignore",
      "docs/architecture/core-platform-ownership.json",
      "docs/08-roadmap/EXECUCAO_MAIN_ONLY.md",
      "docs/09-reference/governance/security/EDGE_FUNCTION_AUTH_POLICY.json",
    ];

    for (const path of buildRequired) {
      expect(isSkippableVercelPath(path), path).toBe(false);
    }
  });

  it("fails open to a real build for mixed or empty change sets", () => {
    expect(
      shouldSkipVercelBuild([
        "docs/03-architecture/checkpoint.md",
        "src/main.tsx",
      ]),
    ).toBe(false);
    expect(
      shouldSkipVercelBuild([
        "docs/03-architecture/checkpoint.md",
        "supabase/migrations/20260831040000_example.sql",
      ]),
    ).toBe(false);
    expect(shouldSkipVercelBuild([])).toBe(false);
  });

  it("preserves last-successful-deployment semantics in shallow clones", () => {
    const previousSha = "a".repeat(40);
    expect(previousCommitFetchArgs(previousSha)).toEqual([
      "fetch",
      "--no-tags",
      "--depth=1",
      "origin",
      previousSha,
    ]);

    const source = readFileSync(
      join(ROOT, "tools/release/vercel-ignore-build.mjs"),
      "utf8",
    );
    expect(source).toContain("VERCEL_GIT_COMMIT_REF");
    expect(source).toContain("automatic branch deployment disabled");
    expect(source).toContain("VERCEL_GIT_PREVIOUS_SHA");
    expect(source).toContain('runGit(["cat-file", "-e"');
    expect(source).toContain('runGit(["remote", "get-url", name])');
    expect(source).toContain('gitRemoteAvailable("origin")');
    expect(source).toContain("origin remote is unavailable in this checkout");
    expect(source).not.toContain("HEAD^");
  });
});

// Regressao onda 298B: `git diff --name-only` lista so o DESTINO de um
// rename. Mover arquivo de deploy para pasta pulavel (src/ -> docs/,
// public/ -> tests/) parecia "so docs mudou" e o build de producao era
// pulado, servindo o bundle antigo sem o arquivo removido/movido.
describe("Vercel ignored build step: renames (CLI real em repo temporario)", () => {
  function runIgnoreStepAfterRename(fromPath, toPath) {
    const repo = mkdtempSync(join(tmpdir(), "vercel-ignore-rename-"));
    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: "test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    };
    const git = (...args) => {
      const result = spawnSync("git", args, { cwd: repo, env: gitEnv, encoding: "utf8" });
      expect(result.status, `git ${args.join(" ")}: ${result.stderr}`).toBe(0);
      return result.stdout.trim();
    };
    try {
      git("init", "-q", "-b", "main");
      const fromAbsolute = join(repo, fromPath);
      mkdirSync(dirname(fromAbsolute), { recursive: true });
      writeFileSync(fromAbsolute, "export const x = 1;\n".repeat(5));
      git("add", "-A");
      git("commit", "-qm", "base");
      const previousSha = git("rev-parse", "HEAD");
      mkdirSync(dirname(join(repo, toPath)), { recursive: true });
      git("mv", fromPath, toPath);
      git("commit", "-qm", "rename");
      const currentSha = git("rev-parse", "HEAD");

      return spawnSync(
        process.execPath,
        [join(ROOT, "tools/release/vercel-ignore-build.mjs")],
        {
          cwd: repo,
          encoding: "utf8",
          env: {
            ...process.env,
            VERCEL_GIT_COMMIT_REF: "main",
            VERCEL_GIT_PREVIOUS_SHA: previousSha,
            VERCEL_GIT_COMMIT_SHA: currentSha,
          },
        },
      );
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  }

  it("forces a build when a deploy file is renamed into a skippable folder", () => {
    for (const [from, to] of [
      ["src/main.tsx", "docs/main.md"],
      ["public/og-image.png", "tests/og-image.png"],
      ["src/main.tsx", "README.md"],
    ]) {
      const result = runIgnoreStepAfterRename(from, to);
      expect(result.status, `${from} -> ${to}: ${result.stdout}`).toBe(1);
      expect(result.stdout).toContain("build required");
      expect(result.stdout).toContain(from);
    }
  });

  it("still skips a rename entirely inside skippable folders", () => {
    const result = runIgnoreStepAfterRename("docs/guia.md", "docs/guia-novo.md");
    expect(result.status, result.stdout).toBe(0);
    expect(result.stdout).toContain("build skipped");
  });

  it("forces a build when a skippable file is renamed into deploy paths", () => {
    const result = runIgnoreStepAfterRename("docs/main.md", "src/main.tsx");
    expect(result.status, result.stdout).toBe(1);
    expect(result.stdout).toContain("build required");
  });
});
