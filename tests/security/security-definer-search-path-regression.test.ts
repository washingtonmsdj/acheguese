import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const BASELINE = "20260825184600_harden_driver_profiles_financial_read.sql";

const ALL_MIGRATION_SOURCES = readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => {
    const sql = readFileSync(join(MIGRATIONS_DIR, name), "utf8");
    return {
      name,
      sql,
      normalizedSql: sql.replace(/--[^\n]*/g, " ").replace(/\s+/g, " "),
    };
  });

const PUBLIC_FUNCTION_REVOKES = [
  ...ALL_MIGRATION_SOURCES.flatMap(({ name, normalizedSql }) =>
    [...normalizedSql.matchAll(
      /\brevoke\s+(?:all(?:\s+privileges)?|execute)\s+on\s+function\s+([^\s(]+)\s*\([^;]*?\)\s+from\s+public\b/gi,
    )].map((match) => ({
      migrationName: name,
      functionName: (match[1] as string).replace(/\"/g, "").toLowerCase(),
    })),
  ),
  ...ALL_MIGRATION_SOURCES.flatMap(({ name, normalizedSql }) => {
    // Some reviewed migrations revoke ACLs through a bounded name array and
    // EXECUTE format(). Recognize only that explicit PUBLIC-revoke pattern.
    if (!normalizedSql.includes(
      "REVOKE ALL ON FUNCTION %I.%I(%s) FROM PUBLIC",
    )) {
      return [];
    }

    const arrays = [
      ...normalizedSql.matchAll(
        /[a-z_]+_function_names\s+text\[\]\s*:=\s*ARRAY\[([^\]]*)\]/gi,
      ),
    ];

    return arrays.flatMap((arrayMatch) =>
      [...(arrayMatch[1] as string).matchAll(/'([a-z_][a-z0-9_]*)'/gi)].map(
        (nameMatch) => ({
          migrationName: name,
          functionName: "public." + (nameMatch[1] as string).toLowerCase(),
        }),
      ),
    );
  }),
];
function migrationsFromBaseline() {
  return ALL_MIGRATION_SOURCES.filter(({ name }) => name >= BASELINE);
}
function functionHeaders(sql: string): string[] {
  const normalized = sql.replace(/--[^\n]*/g, " ");
  const headers: string[] = [];
  const pattern = /create\s+(?:or\s+replace\s+)?function\s+[\s\S]*?\bas\s+\$[A-Za-z0-9_]*\$/gi;

  for (const match of normalized.matchAll(pattern)) {
    headers.push(match[0]);
  }

  return headers;
}

function functionName(header: string): string | null {
  return header.match(/\bfunction\s+([^\s(]+)\s*\(/i)?.[1] ?? null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasHistoricalPublicRevoke(currentMigration: string, fn: string): boolean {
  const normalizedName = fn.replace(/\"/g, "").toLowerCase();
  return PUBLIC_FUNCTION_REVOKES.some(
    ({ migrationName, functionName }) =>
      migrationName < currentMigration && functionName === normalizedName,
  );
}
describe("SECURITY DEFINER regression guard", () => {
  it("keeps every newly declared SECURITY DEFINER function on an explicit search_path", () => {
    const regressions: string[] = [];

    for (const { name, sql } of migrationsFromBaseline()) {
      for (const header of functionHeaders(sql)) {
        if (!/\bsecurity\s+definer\b/i.test(header)) continue;

        if (!/\bset\s+search_path\s*(?:=|to)\s*/i.test(header)) {
          const fn = header.match(/\bfunction\s+([^\s(]+\s*\([^)]*\))/i)?.[1] ?? "unknown function";
          regressions.push(`${name}: ${fn}`);
        }
      }
    }

    expect(
      regressions,
      "new SECURITY DEFINER functions must pin search_path explicitly",
    ).toEqual([]);
  });

  it("revokes PostgreSQL's default PUBLIC execute privilege for every new SECURITY DEFINER", () => {
    const regressions: string[] = [];

    for (const { name, sql } of migrationsFromBaseline()) {
      const normalized = sql.replace(/--[^\n]*/g, " ").replace(/\s+/g, " ");

      for (const header of functionHeaders(sql)) {
        if (!/\bsecurity\s+definer\b/i.test(header)) continue;

        const fn = functionName(header);
        if (!fn) {
          regressions.push(`${name}: unable to resolve function name`);
          continue;
        }

        const revokePublic = new RegExp(
          `\\brevoke\\s+(?:all(?:\\s+privileges)?|execute)\\s+on\\s+function\\s+${escapeRegex(fn)}\\s*\\([^;]*?\\)\\s+from\\s+public\\b`,
          "i",
        );

        const inheritsReviewedPrivileges =
          /\bcreate\s+or\s+replace\s+function\b/i.test(header) &&
          hasHistoricalPublicRevoke(name, fn);

        if (!revokePublic.test(normalized) && !inheritsReviewedPrivileges) {
          regressions.push(`${name}: ${fn}`);
        }
      }
    }

    expect(
      regressions,
      "new SECURITY DEFINER functions must revoke default PUBLIC execution before explicit role grants",
    ).toEqual([]);
  });
});
