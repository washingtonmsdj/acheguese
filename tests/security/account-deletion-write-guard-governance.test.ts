import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const BOUNDARY_MIGRATION =
  "20260826015916_reconcile_account_deletion_authority_live_drift.sql";
const REFRESH_CALL = "private.ensure_pending_deletion_write_guards()";
const REFRESH_STATEMENT = "SELECT " + REFRESH_CALL + ";";

describe("pending deletion write-guard migration governance", () => {
  it("keeps the refreshable guard installer private and versioned", () => {
    const source = readFileSync(
      join(MIGRATIONS_DIR, BOUNDARY_MIGRATION),
      "utf8",
    );

    expect(source).toContain(
      "CREATE FUNCTION private.ensure_pending_deletion_write_guards()",
    );
    expect(source).toContain(
      "REVOKE ALL ON FUNCTION private.ensure_pending_deletion_write_guards() FROM authenticated",
    );
    expect(source).toContain(REFRESH_STATEMENT);
    expect(source).toContain("dependency.deptype = 'e'");
    expect(source).toContain("c.relkind IN ('r', 'p')");
  });

  it("refreshes pending-deletion guards after every later public-table addition", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql") && name > BOUNDARY_MIGRATION)
      .sort()
      .map((name) => ({
        name,
        source: readFileSync(join(MIGRATIONS_DIR, name), "utf8"),
      }));

    for (let index = 0; index < migrations.length; index += 1) {
      const migration = migrations[index];
      const createTableIndex = migration.source.search(
        /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\./i,
      );

      if (createTableIndex < 0) continue;

      const sameMigrationRefreshIndex =
        migration.source.indexOf(REFRESH_STATEMENT);
      const refreshesAfterCreation =
        sameMigrationRefreshIndex > createTableIndex;
      const aLaterMigrationRefreshes = migrations
        .slice(index + 1)
        .some(({ source }) => source.includes(REFRESH_STATEMENT));

      expect(
        refreshesAfterCreation || aLaterMigrationRefreshes,
        migration.name +
          " adds a public table without a same-or-later guard refresh",
      ).toBe(true);
    }
  });
});
