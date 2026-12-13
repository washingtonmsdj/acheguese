import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const BASELINE =
  "20261212670000_harden_public_assets_documents_storage_limits.sql";

function allMigrations() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({
      name,
      sql: readFileSync(join(MIGRATIONS_DIR, name), "utf8"),
    }));
}

function migrationsFromBaseline() {
  return allMigrations().filter(({ name }) => name >= BASELINE);
}

describe("SEC onda15 storage bucket size limits", () => {
  it("bounds public-assets at 10 MB without inventing a MIME policy", () => {
    const baseline = migrationsFromBaseline().find(
      ({ name }) => name === BASELINE,
    );
    expect(baseline, `${BASELINE} must remain versioned`).toBeDefined();

    const sql = baseline?.sql ?? "";
    expect(sql).toContain("id = 'public-assets'");
    expect(sql).toMatch(/file_size_limit\s*=\s*10485760/i);
    // Existence is fail-closed: the lineage never created this bucket.
    expect(sql).toMatch(/public-assets bucket is missing/i);
    // Incompatible existing objects abort instead of being grandfathered.
    expect(sql).toMatch(/metadata->>'size'/);
    // No MIME/public change is applied to public-assets in this migration:
    // its content class is not documented, so only the size is bounded.
    expect(sql).not.toMatch(
      /update\s+storage\.buckets[\s\S]*?allowed_mime_types[\s\S]*?where\s+id\s*=\s*'public-assets'/i,
    );
  });

  it("tightens the dormant private documents bucket from 20 MB to 10 MB", () => {
    const baseline = migrationsFromBaseline().find(
      ({ name }) => name === BASELINE,
    );
    const sql = baseline?.sql ?? "";
    expect(sql).toMatch(/where\s+id\s*=\s*'documents'/i);
    expect(sql).toMatch(/public\s+is\s+false/i);
    expect(sql).toContain("'application/pdf'");
    // The old 20 MB value must not be (re)assigned to documents here.
    expect(sql).not.toMatch(/file_size_limit\s*=\s*20971520/i);
  });

  it("closes the class: closing gate covers the whole known bucket inventory", () => {
    const baseline = migrationsFromBaseline().find(
      ({ name }) => name === BASELINE,
    );
    const sql = baseline?.sql ?? "";
    for (const bucket of [
      "avatars",
      "business_images",
      "classified_images",
      "event_images",
      "post_images",
      "documents",
      "public-assets",
      "tryon",
      "ai-images",
      "verification-documents",
      "media-assets",
      "safety-evidence",
    ]) {
      expect(sql, `closing gate must cover ${bucket}`).toContain(
        `'${bucket}'`,
      );
    }
    expect(sql).toMatch(/file_size_limit\s+is\s+null/i);
  });

  it("no later migration unbounds or loosens these two buckets", () => {
    const regressions = migrationsFromBaseline()
      .filter(({ name }) => name !== BASELINE)
      .filter(({ sql }) => /'(public-assets|documents)'/.test(sql))
      .filter(
        ({ sql }) =>
          /file_size_limit\s*=\s*null/i.test(sql) ||
          /file_size_limit\s*=\s*(20971520|52428800)/i.test(sql),
      )
      .map(({ name }) => name);

    expect(
      regressions,
      "public-assets/documents must stay bounded at the onda15 ceiling",
    ).toEqual([]);
  });

  it("every bucket created in the lineage either sets a size limit or is hardened later", () => {
    const createdWithoutLimit = allMigrations()
      .filter(({ sql }) => /insert\s+into\s+storage\.buckets/i.test(sql))
      .filter(({ sql }) => !/file_size_limit/i.test(sql))
      .map(({ name }) => name)
      .sort();

    // Only the two known historical exceptions: tryon and ai-images were
    // created without limits in 2026-05 and bounded in 2026-08
    // (20260818220456 / 20260818223025). A new entry here means a bucket
    // was born unbounded and nobody hardened it.
    expect(createdWithoutLimit).toEqual([
      "20260502225502_ce92b18e-d82c-43d1-aa1b-bf7d4cbde405.sql",
      "20260513230618_45c6efa1-dd9c-4581-a5ea-91ba0df84f46.sql",
    ]);
  });
});
