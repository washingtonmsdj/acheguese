#!/usr/bin/env node
/**
 * Least-privilege guard for GitHub Actions workflows.
 *
 * Every workflow must declare explicit top-level `permissions:` (otherwise
 * GITHUB_TOKEN inherits the repository default, which may be write-all).
 * `write` grants are fail-closed: only the named, justified exceptions
 * below may use them, at the exact level (top-level vs job) listed.
 * Job-level `permissions:` replaces the top-level block in GitHub Actions,
 * so a job block must restate `contents` explicitly instead of silently
 * dropping the checkout grant.
 *
 * Dependency-free on purpose: runs before `npm ci` in security-check.
 * This is a targeted structural validator for the permissions surface
 * (duplicate top-level keys, tabs, inline read-all/write-all, unknown
 * permission names, stray `write` values), not a general YAML parser.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const KNOWN_PERMISSIONS = new Set([
  "actions",
  "attestations",
  "checks",
  "contents",
  "deployments",
  "discussions",
  "id-token",
  "issues",
  "models",
  "packages",
  "pages",
  "pull-requests",
  "repository-projects",
  "security-events",
  "statuses",
]);

// Justified write exceptions. Adding an entry here is a security review
// decision: name the workflow, the grant, and why read is not enough.
export const TOP_LEVEL_WRITE_ALLOWLIST = {
  // Deletes stale milestone-zero branch refs via the GitHub API.
  "milestone-zero-branch-hygiene.yml": ["contents"],
  // Pushes the automation branch, opens/closes the sync PR and dispatches
  // the source gates for the generated head.
  "supabase-types-sync.yml": ["actions", "contents", "pull-requests"],
};

export const JOB_LEVEL_WRITE_ALLOWLIST = {
  // Authenticated E2E fixture broker exchanges the GitHub OIDC token;
  // scoped to the single authenticated_account_e2e job, never top-level.
  "ssot-tests.yml": ["id-token"],
  // Reusable caller: ssot-tests declara id-token: write num job; sem
  // conceder aqui o GitHub recusa o reusable inteiro no startup.
  "required-gate.yml": ["id-token"],
};

function parsePermissionsBlock(lines, startIndex, entryIndent, errors, label) {
  const entries = new Map();
  const entryPattern = new RegExp(
    `^ {${entryIndent}}([a-z][a-z-]*):\\s*(read|write|none)\\s*(?:#.*)?$`,
  );
  let index = startIndex + 1;
  for (; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const indent = line.length - line.trimStart().length;
    if (indent < entryIndent) break;
    const match = line.match(entryPattern);
    if (!match) {
      errors.push(`${label}: malformed permissions entry: ${line.trim()}`);
      continue;
    }
    const [, key, value] = match;
    if (!KNOWN_PERMISSIONS.has(key)) {
      errors.push(`${label}: unknown permission "${key}"`);
    }
    if (entries.has(key)) {
      errors.push(`${label}: duplicate permission "${key}"`);
    }
    entries.set(key, value);
  }
  if (entries.size === 0) {
    errors.push(`${label}: permissions block is empty`);
  }
  return { entries, endIndex: index };
}

export function validateWorkflowPermissions(fileName, source) {
  const errors = [];
  const label = fileName;
  if (source.includes("\t")) {
    errors.push(`${label}: tab character is not valid YAML indentation`);
  }
  const lines = source.split(/\r?\n/);

  const topLevelKeys = [];
  lines.forEach((line) => {
    const match = line.match(/^([A-Za-z][\w-]*):/);
    if (match) topLevelKeys.push(match[1]);
  });
  for (const required of ["name", "on", "jobs"]) {
    if (!topLevelKeys.includes(required)) {
      errors.push(`${label}: missing top-level "${required}:"`);
    }
  }
  const duplicates = topLevelKeys.filter(
    (key, index) => topLevelKeys.indexOf(key) !== index,
  );
  for (const key of new Set(duplicates)) {
    errors.push(`${label}: duplicate top-level key "${key}"`);
  }

  const consumed = new Set();
  let topLevelBlocks = 0;
  lines.forEach((line, index) => {
    const isTop = /^permissions:/.test(line);
    const isJob = /^ {4}permissions:/.test(line);
    if (!isTop && !isJob) return;
    const level = isTop ? "top-level" : "job-level";
    if (!/^\s*permissions:\s*(?:#.*)?$/.test(line)) {
      errors.push(
        `${label}: inline ${level} permissions are forbidden (no read-all/write-all): ${line.trim()}`,
      );
      consumed.add(index);
      return;
    }
    const { entries, endIndex } = parsePermissionsBlock(
      lines,
      index,
      isTop ? 2 : 6,
      errors,
      label,
    );
    for (let i = index; i < endIndex; i += 1) consumed.add(i);
    if (isTop) topLevelBlocks += 1;
    const allowlist = isTop
      ? (TOP_LEVEL_WRITE_ALLOWLIST[fileName] ?? [])
      : (JOB_LEVEL_WRITE_ALLOWLIST[fileName] ?? []);
    for (const [key, value] of entries) {
      if (value === "write" && !allowlist.includes(key)) {
        errors.push(
          `${label}: ${level} "${key}: write" is not in the justified allowlist`,
        );
      }
    }
    if (isJob && !entries.has("contents")) {
      errors.push(
        `${label}: job-level permissions replace the top-level block and must restate "contents" explicitly`,
      );
    }
  });
  if (topLevelBlocks === 0) {
    errors.push(
      `${label}: missing explicit top-level permissions (GITHUB_TOKEN would inherit the repository default)`,
    );
  }

  lines.forEach((line, index) => {
    if (consumed.has(index)) return;
    if (/^\s*[a-z][a-z-]*:\s*write\s*$/.test(line)) {
      errors.push(
        `${label}: stray "write" grant outside a permissions block: ${line.trim()}`,
      );
    }
  });

  return errors;
}

export function validateWorkflowDirectory(workflowsDir) {
  const files = readdirSync(workflowsDir)
    .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
    .sort();
  const errors = [];
  for (const fileName of files) {
    const source = readFileSync(join(workflowsDir, fileName), "utf8");
    errors.push(...validateWorkflowPermissions(fileName, source));
  }
  return { files, errors };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const workflowsDir = resolve(
    process.argv[2] ?? join(process.cwd(), ".github", "workflows"),
  );
  const { files, errors } = validateWorkflowDirectory(workflowsDir);
  if (errors.length > 0) {
    console.error("Workflow permissions guard FAILED:");
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log(
    `Workflow permissions guard OK: ${files.length} workflows, explicit top-level permissions, write grants allowlisted only.`,
  );
}
