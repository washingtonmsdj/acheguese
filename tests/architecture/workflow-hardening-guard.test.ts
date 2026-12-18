import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

// js-yaml é dependência direta sem tipos publicados no repo.
const yaml = createRequire(import.meta.url)("js-yaml") as {
  load: (source: string) => unknown;
};

const ROOT = process.cwd();
const WORKFLOWS_DIR = path.join(ROOT, ".github/workflows");

// SSOT do hardening de CI: todo workflow declara permissions top-level
// mínimas (nunca o default permissivo do GITHUB_TOKEN) e todo job tem
// timeout-minutes explícito (nunca o teto de 360 min do runner).
// Escrita top-level só existe onde o workflow publica de fato; qualquer
// novo escopo `write` precisa entrar aqui com justificativa, não passar
// despercebido num workflow novo.
const TOP_LEVEL_WRITE_ALLOWLIST: Record<string, string[]> = {
  // Apaga branches mergeadas/obsoletas.
  "milestone-zero-branch-hygiene.yml": ["contents"],
  // Commita tipos gerados, abre PR e redispara workflows.
  "supabase-types-sync.yml": ["actions", "contents", "pull-requests"],
};

const MAX_TIMEOUT_MINUTES = 180;

interface Workflow {
  permissions?: unknown;
  jobs?: Record<string, { "timeout-minutes"?: unknown }>;
}

function loadWorkflows(): { file: string; workflow: Workflow }[] {
  return fs
    .readdirSync(WORKFLOWS_DIR)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort()
    .map((file) => ({
      file,
      workflow: yaml.load(
        fs.readFileSync(path.join(WORKFLOWS_DIR, file), "utf8"),
      ) as Workflow,
    }));
}

describe("workflow hardening guard", () => {
  const workflows = loadWorkflows();

  it("covers every workflow file", () => {
    expect(workflows.length).toBeGreaterThan(0);
    for (const { file, workflow } of workflows) {
      expect(workflow.jobs, `${file} sem jobs`).toBeTruthy();
    }
  });

  it("requires explicit minimal top-level permissions in every workflow", () => {
    for (const { file, workflow } of workflows) {
      const permissions = workflow.permissions;
      expect(
        permissions,
        `${file} sem permissions top-level (default permissivo)`,
      ).toBeTypeOf("object");
      const scopes = permissions as Record<string, string>;
      expect(Object.keys(scopes).length, `${file} permissions vazio`).toBeGreaterThan(0);
      for (const [scope, level] of Object.entries(scopes)) {
        expect(["read", "write", "none"], `${file} ${scope}: ${level}`).toContain(level);
      }
      const writeScopes = Object.entries(scopes)
        .filter(([, level]) => level === "write")
        .map(([scope]) => scope)
        .sort();
      expect(
        writeScopes,
        `${file} escopos write top-level fora do allowlist SSOT`,
      ).toEqual([...(TOP_LEVEL_WRITE_ALLOWLIST[file] ?? [])].sort());
    }
  });

  it("requires a bounded timeout-minutes on every job", () => {
    for (const { file, workflow } of workflows) {
      for (const [jobId, job] of Object.entries(workflow.jobs ?? {})) {
        // Job que chama reusable workflow nao aceita timeout-minutes no
        // GitHub Actions; o limite vive nos jobs do workflow chamado.
        if (typeof job.uses === "string") continue;
        const timeout = job["timeout-minutes"];
        expect(
          typeof timeout,
          `${file} job ${jobId} sem timeout-minutes`,
        ).toBe("number");
        expect(timeout as number, `${file} job ${jobId}`).toBeGreaterThan(0);
        expect(timeout as number, `${file} job ${jobId}`).toBeLessThanOrEqual(
          MAX_TIMEOUT_MINUTES,
        );
      }
    }
  });
});
