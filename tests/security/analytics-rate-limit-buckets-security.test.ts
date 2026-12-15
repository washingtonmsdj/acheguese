import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIGRATION = join(
  ROOT,
  "supabase",
  "migrations",
  "20261212692000_analytics_rate_limit_buckets_hardening.sql",
);
const sql = readFileSync(MIGRATION, "utf8");
const lineage = JSON.parse(
  readFileSync(
    join(ROOT, "supabase", "migration-lineage-reconciliation.json"),
    "utf8",
  ),
) as {
  forwardPendingVersions: string[];
  additionalForwardMigrations: { version: string; file: string }[];
};

function functionBody(name: string): string {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf("$function$;", start);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end);
}

describe("analytics rate-limit buckets hardening", () => {
  it("keeps the audited limits and window unchanged", () => {
    const enforce = functionBody(
      "private.enforce_analytics_ingest_rate_limits",
    );
    expect(enforce).toMatch(
      /consume_analytics_ingest_rate_limit\(\s*'network',[\s\S]*?240\s*\)/,
    );
    expect(enforce).toMatch(
      /consume_analytics_ingest_rate_limit\(\s*'user',[\s\S]*?120\s*\)/,
    );
    expect(enforce).toMatch(
      /consume_analytics_ingest_rate_limit\(\s*'session',[\s\S]*?120\s*\)/,
    );
    const consume = functionBody(
      "private.consume_analytics_ingest_rate_limit",
    );
    expect(consume).toContain("interval '1 minute'");
  });

  it("rejects at-limit requests before locking the bucket row", () => {
    const consume = functionBody(
      "private.consume_analytics_ingest_rate_limit",
    );
    const earlySelect = consume.indexOf(
      "SELECT limits.request_count, limits.window_started_at",
    );
    const earlyRaise = consume.indexOf("analytics_rate_limit_exceeded");
    const upsert = consume.indexOf(
      "INSERT INTO private.analytics_ingest_rate_limits",
    );
    expect(earlySelect).toBeGreaterThanOrEqual(0);
    expect(earlyRaise).toBeGreaterThan(earlySelect);
    expect(upsert).toBeGreaterThan(earlyRaise);
    // The early read must not lock, and the upsert post-check stays.
    expect(consume.slice(earlySelect, upsert)).not.toMatch(/for\s+update/i);
    expect(consume).toMatch(/if\s+v_count\s*>\s*p_limit/i);
    expect(consume).toMatch(
      /v_existing_window_started_at\s*>\s*v_now\s*-\s*interval\s*'1 minute'/i,
    );
    expect(consume).toMatch(/v_existing_count\s*>=\s*p_limit/i);
  });

  it("normalizes IPv4-mapped IPv6 instead of collapsing into ::/64", () => {
    const enforce = functionBody(
      "private.enforce_analytics_ingest_rate_limits",
    );
    expect(enforce).toContain("'cf-connecting-ip'");
    expect(enforce).not.toContain("x-forwarded-for");
    expect(enforce).toContain("host(v_client_ip)::inet");
    expect(enforce).toContain("inet '::ffff:0.0.0.0/96'");
    expect(enforce).toContain(
      "v_mapped_host := v_client_ip - inet '::ffff:0.0.0.0'",
    );
    expect(enforce).toMatch(
      /family\(v_client_ip\)\s+when\s+6\s+then\s+64\s+else\s+32/i,
    );
  });

  it("bounds prune cost and retention", () => {
    expect(sql).toMatch(
      /create\s+index\s+if\s+not\s+exists\s+analytics_ingest_rate_limits_updated_at_idx\s+on\s+private\.analytics_ingest_rate_limits\s*\(updated_at\)/i,
    );
    const prune = functionBody("private.prune_analytics_ingest_rate_limits");
    expect(prune).toContain("p_batch_size integer DEFAULT 20000");
    expect(prune).toContain(
      "updated_at < clock_timestamp() - interval '1 hour'",
    );
    expect(sql).toContain("'*/15 * * * *'");
    expect(sql).toContain("acheguese-analytics-ingest-rate-limit-retention");
  });

  it("rejects a foreign session before consuming quota", () => {
    const track = functionBody("public.track_analytics_event");
    const precheck = track.indexOf("analytics_session_not_owned");
    const enforceCall = track.indexOf(
      "PERFORM private.enforce_analytics_ingest_rate_limits",
    );
    expect(precheck).toBeGreaterThanOrEqual(0);
    expect(enforceCall).toBeGreaterThan(precheck);
    // The lock-free pre-check is not the only check: the FOR UPDATE
    // re-check after the event insert still closes the race.
    expect(
      track.match(/raise\s+exception\s+'analytics_session_not_owned'/gi),
    ).toHaveLength(2);
    expect(track).toMatch(/for\s+update/i);
    expect(sql).toContain(
      "-- security-authority: public-rpc public.track_analytics_event",
    );
  });

  it("keeps least-privilege revokes on every redefined function", () => {
    for (const fn of [
      "private.consume_analytics_ingest_rate_limit(text, text, integer)",
      "private.enforce_analytics_ingest_rate_limits(uuid, text)",
      "private.prune_analytics_ingest_rate_limits(integer)",
    ]) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION ${fn}`);
    }
    expect(sql).toMatch(
      /revoke\s+all\s+on\s+function\s+public\.track_analytics_event[\s\S]*?from\s+public/i,
    );
    expect(sql).toMatch(
      /grant\s+execute\s+on\s+function\s+public\.track_analytics_event[\s\S]*?to\s+anon, authenticated, service_role/i,
    );
  });

  it("registers the forward migration in the lineage manifest", () => {
    expect(lineage.forwardPendingVersions).toContain("20261212692000");
    expect(
      lineage.additionalForwardMigrations.some(
        (entry) =>
          entry.version === "20261212692000" &&
          entry.file ===
            "20261212692000_analytics_rate_limit_buckets_hardening.sql",
      ),
    ).toBe(true);
  });
});
