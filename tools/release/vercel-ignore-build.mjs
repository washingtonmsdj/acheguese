#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CRITICAL_DOC_PREFIXES = [
  "docs/architecture/",
  "docs/09-reference/governance/security/",
];

const CRITICAL_DOC_FILES = new Set([
  "docs/08-roadmap/EXECUCAO_MAIN_ONLY.md",
]);

const PRODUCTION_GIT_BRANCH = "main";

const NON_DEPLOY_RELEASE_TOOL_FILES = new Set([
  "tools/release/preflight-authenticated-e2e-broker.ts",
  "tools/release/preflight-production-territorial-data-plane.ts",
  "tools/release/run-business-lifecycle-authenticated.mjs",
  "tools/release/run-education-lifecycle-authenticated.mjs",
  "tools/release/run-mvp-regression-tests.mjs",
  "tools/release/run-mvp-unit-tests.mjs",
]);

function normalizePath(filePath) {
  return String(filePath ?? "")
    .trim()
    .replaceAll("\\", "/")
    .replace(/^\.\//, "");
}

export function isSkippableVercelPath(filePath) {
  const normalized = normalizePath(filePath);
  if (!normalized) return false;

  if (NON_DEPLOY_RELEASE_TOOL_FILES.has(normalized)) return true;

  if (normalized.startsWith(".github/")) return true;
  if (normalized.startsWith("tests/")) return true;
  if (normalized.startsWith("e2e/")) return true;

  if (normalized.startsWith("docs/")) {
    if (CRITICAL_DOC_FILES.has(normalized)) return false;
    return !CRITICAL_DOC_PREFIXES.some((prefix) =>
      normalized.startsWith(prefix),
    );
  }

  if (!normalized.includes("/") && normalized.toLowerCase().endsWith(".md")) {
    return true;
  }

  return false;
}

export function shouldSkipAutomaticBranchBuild(commitRef) {
  const normalized = String(commitRef ?? "").trim();
  return normalized.length > 0 && normalized !== PRODUCTION_GIT_BRANCH;
}

export function shouldSkipVercelBuild(changedPaths) {
  return changedPaths.length > 0 && changedPaths.every(isSkippableVercelPath);
}

export function previousCommitFetchArgs(sha) {
  return ["fetch", "--no-tags", "--depth=1", "origin", sha];
}

export function changedPathsDiffArgs(previousSha, currentSha) {
  // --no-renames e obrigatorio: com deteccao de rename, --name-only lista
  // so o destino. Mover arquivo de deploy para pasta pulavel
  // (src/main.tsx -> docs/main.md) parecia "so docs mudou" e o build de
  // producao era pulado, servindo o bundle antigo. Sem rename, o diff vira
  // delete+add e a origem de deploy forca o build; rename dentro de
  // pastas pulaveis continua pulavel (origem e destino pulaveis).
  return [
    "diff",
    "--no-renames",
    "--name-only",
    "--diff-filter=ACDMRTUXB",
    previousSha,
    currentSha,
    "--",
  ];
}

function runGit(args) {
  return spawnSync("git", args, {
    cwd: process.cwd(),
    encoding: "utf8",
    shell: false,
  });
}

function gitCommitAvailable(sha) {
  const result = runGit(["cat-file", "-e", `${sha}^{commit}`]);
  return !result.error && result.status === 0;
}

function gitRemoteAvailable(name) {
  const result = runGit(["remote", "get-url", name]);
  return (
    !result.error &&
    result.status === 0 &&
    String(result.stdout ?? "").trim().length > 0
  );
}

function ensureGitCommitAvailable(sha) {
  if (gitCommitAvailable(sha)) {
    return { available: true, fetched: false, detail: "" };
  }

  if (!gitRemoteAvailable("origin")) {
    return {
      available: false,
      fetched: false,
      detail: "origin remote is unavailable in this checkout",
    };
  }

  const fetchResult = runGit(previousCommitFetchArgs(sha));
  if (fetchResult.error || fetchResult.status !== 0) {
    const detail = String(
      fetchResult.stderr ?? fetchResult.error?.message ?? "git fetch failed",
    ).trim();
    return { available: false, fetched: false, detail };
  }

  if (!gitCommitAvailable(sha)) {
    return {
      available: false,
      fetched: true,
      detail: "fetched previous deployment commit but it remains unavailable",
    };
  }

  return { available: true, fetched: true, detail: "" };
}

function continueBuild(reason) {
  console.log(`[vercel-ignore] build required: ${reason}`);
  process.exit(1);
}

function main() {
  const commitRef = String(process.env.VERCEL_GIT_COMMIT_REF ?? "").trim();
  const previousSha = String(process.env.VERCEL_GIT_PREVIOUS_SHA ?? "").trim();
  const currentSha =
    String(process.env.VERCEL_GIT_COMMIT_SHA ?? "HEAD").trim() || "HEAD";

  if (shouldSkipAutomaticBranchBuild(commitRef)) {
    console.log(
      `[vercel-ignore] build skipped: automatic branch deployment disabled for ${commitRef}; production builds are reserved for ${PRODUCTION_GIT_BRANCH}`,
    );
    process.exit(0);
  }

  if (!/^[0-9a-f]{40}$/i.test(previousSha)) {
    continueBuild("VERCEL_GIT_PREVIOUS_SHA is unavailable or invalid");
  }

  const previousCommit = ensureGitCommitAvailable(previousSha);
  if (!previousCommit.available) {
    continueBuild(
      previousCommit.detail
        ? `previous successful deployment commit unavailable: ${previousCommit.detail}`
        : "previous successful deployment commit unavailable",
    );
  }

  if (previousCommit.fetched) {
    console.log("[vercel-ignore] fetched previous successful deployment commit");
  }

  const diff = runGit(changedPathsDiffArgs(previousSha, currentSha));

  if (diff.error || diff.status !== 0) {
    const detail = String(
      diff.stderr ?? diff.error?.message ?? "git diff failed",
    ).trim();
    continueBuild(detail || "git diff failed");
  }

  const changedPaths = String(diff.stdout ?? "")
    .split(/\r?\n/)
    .map(normalizePath)
    .filter(Boolean);

  if (!shouldSkipVercelBuild(changedPaths)) {
    const buildPaths = changedPaths.filter(
      (path) => !isSkippableVercelPath(path),
    );
    continueBuild(
      buildPaths.length > 0
        ? `deploy-relevant changes: ${buildPaths.join(", ")}`
        : "no safely skippable change set was detected",
    );
  }

  console.log(
    `[vercel-ignore] build skipped: only non-deploy paths changed (${changedPaths.join(", ")})`,
  );
  process.exit(0);
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
  main();
}
