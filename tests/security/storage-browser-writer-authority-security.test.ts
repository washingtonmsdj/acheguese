import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const MIGRATIONS = join(ROOT, "supabase", "migrations");
const LOCKDOWN = "20260830100944_lock_ai_images_and_dormant_documents_storage_g5.sql";

function migrationsAfterLockdown() {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql") && name > LOCKDOWN)
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS, name), "utf8") }));
}

// Onda 16 — the verdict must come from the policy statement itself.
// The previous matcher flagged a migration when the words "documents"
// or "ai-images" appeared ANYWHERE in the file next to any
// `to (public|anon|authenticated)` clause. That false-positived on the
// G6/G7 migrations of 2026-09: they create RLS policies on ordinary
// tables (business_claims, driver_data) and merely mention a `documents`
// jsonb column / `documents_verified` fields — no storage policy at all.
//
// A CREATE POLICY only governs storage when it targets storage.objects,
// and it only governs a bucket when its bucket_id predicate names that
// bucket with an exact match ('verification-documents' is NOT the
// 'documents' bucket) or when it has no bucket_id predicate at all
// (unscoped policy = applies to every bucket, fail-closed reading).

interface StoragePolicy {
  command: string; // select | insert | update | delete | all
  roles: string[]; // TO clause roles; Postgres default is PUBLIC
  buckets: string[] | null; // null = no bucket_id predicate (all buckets)
}

function storagePolicies(sql: string): StoragePolicy[] {
  const policies: StoragePolicy[] = [];
  const header =
    /create\s+policy\s+(?:"[^"]+"|[\w]+)\s+on\s+"?storage"?\s*\.\s*"?objects"?\b/gi;
  let match: RegExpExecArray | null;
  while ((match = header.exec(sql)) !== null) {
    const end = sql.indexOf(";", match.index);
    const statement = sql.slice(match.index, end === -1 ? sql.length : end);

    const command = (
      statement.match(/\bfor\s+(select|insert|update|delete|all)\b/i)?.[1] ??
      "all" // Postgres: CREATE POLICY without FOR applies to all commands
    ).toLowerCase();

    let roles = ["public"]; // Postgres: CREATE POLICY without TO targets PUBLIC
    const toClause = statement.match(
      /\bto\s+([\s\S]+?)(?=\s+(?:using|with\s+check)\b|$)/i,
    );
    if (toClause) {
      roles = toClause[1]
        .split(",")
        .map((role) => role.replace(/["\s]/g, "").toLowerCase())
        .filter(Boolean);
    }

    const buckets: string[] = [];
    for (const eq of statement.matchAll(/bucket_id\s*=\s*'([^']+)'/gi)) {
      buckets.push(eq[1]);
    }
    for (const list of statement.matchAll(/bucket_id\s+in\s*\(([^)]*)\)/gi)) {
      for (const literal of list[1].matchAll(/'([^']+)'/g)) {
        buckets.push(literal[1]);
      }
    }

    policies.push({
      command,
      roles,
      buckets: buckets.length > 0 ? buckets : null,
    });
  }
  return policies;
}

const BROWSER_ROLES = ["public", "anon", "authenticated"];
const WRITER_COMMANDS = ["insert", "update", "delete", "all"];

function coversBucket(policy: StoragePolicy, bucket: string) {
  return policy.buckets === null || policy.buckets.includes(bucket);
}

function browserWriterOffenders(
  migrations: { name: string; sql: string }[],
): string[] {
  const offenders: string[] = [];

  for (const { name, sql } of migrations) {
    for (const policy of storagePolicies(sql)) {
      if (!policy.roles.some((role) => BROWSER_ROLES.includes(role))) {
        continue; // service_role-only policies are server authority, not browser
      }

      if (
        WRITER_COMMANDS.includes(policy.command) &&
        coversBucket(policy, "ai-images")
      ) {
        offenders.push(`${name}: ai-images browser writer`);
      }

      if (coversBucket(policy, "documents")) {
        offenders.push(`${name}: documents browser policy`);
      }
    }
  }

  return offenders;
}

describe("G5 Storage browser writer authority", () => {
  it("keeps ai-images server-generated and documents fail-closed", () => {
    const sql = readFileSync(join(MIGRATIONS, LOCKDOWN), "utf8");

    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"ai-images owner insert"/i);
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"ai-images owner update"/i);
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"ai-images owner delete"/i);
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Users can view their own documents"/i);
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Users can upload their own documents"/i);
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Users can delete their own documents"/i);
  });

  it("rejects future browser writers for ai-images or any browser policy for documents", () => {
    expect(
      browserWriterOffenders(migrationsAfterLockdown()),
      "Storage authority expansion requires a new owner/SSOT decision",
    ).toEqual([]);
  });

  it("ignores ordinary-table policies that merely mention documents (G6/G7 regression)", () => {
    const sql = `
      CREATE POLICY business_claims_owner_insert
        ON public.business_claims FOR INSERT TO authenticated
        WITH CHECK (private.business_claim_has_official_evidence(documents));
    `;
    expect(browserWriterOffenders([{ name: "synthetic.sql", sql }])).toEqual(
      [],
    );
  });

  it("flags a browser policy on the documents bucket, read or write", () => {
    const insert = `
      CREATE POLICY "docs upload" ON storage.objects FOR INSERT TO authenticated
        WITH CHECK (bucket_id = 'documents');
    `;
    const select = `
      CREATE POLICY "docs read" ON storage.objects FOR SELECT TO anon
        USING (bucket_id = 'documents');
    `;
    expect(browserWriterOffenders([{ name: "a.sql", sql: insert }])).toEqual([
      "a.sql: documents browser policy",
    ]);
    expect(browserWriterOffenders([{ name: "b.sql", sql: select }])).toEqual([
      "b.sql: documents browser policy",
    ]);
  });

  it("flags browser writers, but not readers, on the ai-images bucket", () => {
    const writer = `
      CREATE POLICY "ai write" ON storage.objects FOR UPDATE TO public
        USING (bucket_id = 'ai-images');
    `;
    const reader = `
      CREATE POLICY "ai read" ON storage.objects FOR SELECT TO public
        USING (bucket_id = 'ai-images');
    `;
    expect(browserWriterOffenders([{ name: "a.sql", sql: writer }])).toEqual([
      "a.sql: ai-images browser writer",
    ]);
    expect(browserWriterOffenders([{ name: "b.sql", sql: reader }])).toEqual(
      [],
    );
  });

  it("treats an unscoped storage policy as covering every bucket", () => {
    const sql = `
      CREATE POLICY "open write" ON storage.objects FOR INSERT TO authenticated
        WITH CHECK (true);
    `;
    expect(browserWriterOffenders([{ name: "a.sql", sql }])).toEqual([
      "a.sql: ai-images browser writer",
      "a.sql: documents browser policy",
    ]);
  });

  it("does not confuse verification-documents with the documents bucket", () => {
    const sql = `
      CREATE POLICY "verification upload" ON storage.objects FOR INSERT
        TO authenticated WITH CHECK (bucket_id = 'verification-documents');
    `;
    expect(browserWriterOffenders([{ name: "a.sql", sql }])).toEqual([]);
  });

  it("ignores service_role-only storage policies", () => {
    const sql = `
      CREATE POLICY "server docs" ON storage.objects FOR INSERT TO service_role
        WITH CHECK (bucket_id = 'documents');
    `;
    expect(browserWriterOffenders([{ name: "a.sql", sql }])).toEqual([]);
  });
});
