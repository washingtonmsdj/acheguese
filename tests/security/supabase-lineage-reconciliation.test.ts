import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { verifyReconciliation } from "../../tools/ci/verify-supabase-lineage-reconciliation.mjs";

const ROOT = process.cwd();
const DIRECTORY = resolve(ROOT, "supabase", "migrations");
const manifest = JSON.parse(
  readFileSync(resolve(ROOT, "supabase", "migration-lineage-reconciliation.json"), "utf8"),
);

function versions(): string[] {
  return readdirSync(DIRECTORY)
    .map((name) => /^(\d{14})_.*\.sql$/.exec(name)?.[1] ?? null)
    .filter((value): value is string => Boolean(value))
    .sort();
}

function table(remoteVersions: Set<string>, extraLocal: string[] = []): string {
  const all = [...new Set([...versions(), ...extraLocal])].sort();
  return [
    "    LOCAL          │     REMOTE       │ TIME (UTC)",
    "──────────────────┼──────────────────┼────────────────",
    ...all.map((version) => {
      const local = versions().includes(version) || extraLocal.includes(version) ? version : "";
      const remote = remoteVersions.has(version) ? version : "";
      return ` ${local.padEnd(16)} │ ${remote.padEnd(16)} │ 2026-11-13`;
    }),
  ].join("\n");
}

describe("Supabase lineage reconciliation contract", () => {
  const all = versions();
  const repair = new Set<string>(manifest.repairAppliedVersions);
  const forward = new Set<string>(manifest.forwardPendingVersions);

  it("accepts the exact pre-repair state only", () => {
    const remote = new Set(all.filter((version) => !repair.has(version) && !forward.has(version)));
    const state = verifyReconciliation({
      output: table(remote),
      directory: DIRECTORY,
      manifest,
      phase: "before",
    });
    expect(state.ok).toBe(true);
    expect(state.localOnly).toEqual(
      [...new Set([...repair, ...forward])].sort(),
    );
    expect(state.remoteOnly).toEqual([]);
    expect(state.missingRemoteAliases).toEqual([]);
  });

  it("accepts the same pre-repair ledger from the Management API", () => {
    const remote = all
      .filter((version) => !repair.has(version) && !forward.has(version))
      .map((version) => ({ version, name: `migration_${version}` }));
    const state = verifyReconciliation({
      remoteHistory: remote,
      directory: DIRECTORY,
      manifest,
      phase: "before",
    });
    expect(state.ok).toBe(true);
    expect(state.localOnly).toEqual(
      [...new Set([...repair, ...forward])].sort(),
    );
    expect(state.remoteOnly).toEqual([]);
    expect(state.missingRemoteAliases).toEqual([]);
  });

  it("accepts only forward migrations after tracking repair", () => {
    const remote = new Set(all.filter((version) => !forward.has(version)));
    const state = verifyReconciliation({
      output: table(remote),
      directory: DIRECTORY,
      manifest,
      phase: "after-repair",
    });
    expect(state.ok).toBe(true);
    expect(state.localOnly).toEqual([...forward].sort());
  });

  it("accepts a fully synchronized ledger after the forward push", () => {
    const state = verifyReconciliation({
      output: table(new Set(all)),
      directory: DIRECTORY,
      manifest,
      phase: "after-push",
    });
    expect(state.ok).toBe(true);
    expect(state.localOnly).toEqual([]);
    expect(state.remoteOnly).toEqual([]);
  });

  it("preserves the duplicate historical remote execution as two tombstones", () => {
    const duplicateName = manifest.aliases.filter(
      (entry: { canonicalVersion: string }) => entry.canonicalVersion === "20260926011200",
    );
    expect(duplicateName).toHaveLength(2);
    expect(duplicateName.map((entry: { remoteVersion: string }) => entry.remoteVersion).sort())
      .toEqual(["20260926011402", "20260926012211"]);
  });

  it("rejects any unexpected pending migration before repair", () => {
    const remote = new Set(all.filter((version) => !repair.has(version) && !forward.has(version)));
    remote.delete("20261001054425");
    const state = verifyReconciliation({
      output: table(remote),
      directory: DIRECTORY,
      manifest,
      phase: "before",
    });
    expect(state.ok).toBe(false);
    expect(state.unexpectedLocalOnly).toContain("20261001054425");
  });

  it("requires every remote alias file to remain comment-only", () => {
    for (const entry of manifest.aliases) {
      const sql = readFileSync(resolve(DIRECTORY, entry.remoteTombstoneFile), "utf8");
      const executable = sql
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("--"));
      expect(executable, entry.remoteTombstoneFile).toEqual([]);
    }
  });
  it("keeps read-only lineage inspection independent from the restricted mutation runner", () => {
    const workflow = readFileSync(
      resolve(ROOT, ".github/workflows/supabase-main-db-push.yml"),
      "utf8",
    );

    expect(workflow).toContain("inspect_production_db:");
    expect(workflow).toContain("name: Read-only migration lineage diagnostic");
    expect(workflow).toContain("runs-on: ubuntu-latest");
    expect(workflow).toContain("apply_production_db:");
    expect(workflow).toContain("needs: inspect_production_db");
    expect(workflow).toContain(
      "github.event_name == 'workflow_dispatch' && inputs.apply == true",
    );
    expect(workflow).toContain("acheguese-heavy-windows");
    expect(workflow).toContain("verify-supabase-lineage-reconciliation.mjs");
    expect(workflow).toContain("migration repair @versions --status applied");
    expect(workflow).toContain("db push --db-url $env:SUPABASE_DB_URL --dry-run");
    expect(workflow).not.toContain("db push --linked");
    expect(
      workflow.indexOf("db push --db-url $env:SUPABASE_DB_URL --dry-run"),
    ).toBeLessThan(
      workflow.indexOf("db push --db-url $env:SUPABASE_DB_URL\n"),
    );
    expect(workflow).toContain("functions deploy profile-rpc");
    expect(workflow).toContain("profile-rpc must remain verify_jwt=true");

    const inspectStart = workflow.indexOf("  inspect_production_db:");
    const applyStart = workflow.indexOf("  apply_production_db:");
    expect(inspectStart).toBeGreaterThanOrEqual(0);
    expect(applyStart).toBeGreaterThan(inspectStart);
    const inspectJob = workflow.slice(inspectStart, applyStart);
    expect(inspectJob).toContain("/database/migrations");
    expect(inspectJob).toContain("/database/query/read-only");
    expect(inspectJob).toContain(
      "SELECT version::text AS version FROM supabase_migrations.schema_migrations ORDER BY version",
    );
    expect(inspectJob).toContain("--remote-json");
    expect(inspectJob).not.toContain("SUPABASE_DB_PASSWORD");
    expect(inspectJob).not.toContain("migration list --linked");
    // Comando de repair, não a menção em prosa ("migration repair, SQL
    // push") do echo do job read-only: literal com espaço final era
    // contornado pela normalização do scanner (negative-bypass revelado
    // quando a fonte via constante passou a mapear).
    expect(inspectJob).not.toContain("migration repair @versions");
    expect(inspectJob).not.toContain("db push ");
    expect(inspectJob).not.toContain("functions deploy ");

    expect(workflow).not.toContain("applyOnMainPush");
    expect(workflow).not.toContain("APPLY_5_LGPD_MIGRATIONS");
    expect(workflow).not.toContain("--include-all");
    expect(workflow).not.toContain("--status reverted");
    expect(workflow).not.toContain("db reset");
    expect(workflow).not.toContain("functions deploy privacy-rpc");
  });

});
