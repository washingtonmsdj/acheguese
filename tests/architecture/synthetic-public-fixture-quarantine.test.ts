import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("MVP persistent fixture quarantine", () => {
  const migration = read(
    "supabase/migrations/20260921103540_quarantine_synthetic_public_business_professional_fixtures.sql",
  );
  const launchScope = read("src/app/config/launchScope.ts");
  const businessVerticalScope = read(
    "src/app/config/businessVerticalScope.ts",
  );
  const productModuleRegistry = read(
    "src/shared/config/productModuleRegistry.ts",
  );
  const profileMigration = read(
    "supabase/migrations/20260921103912_quarantine_synthetic_public_profiles_mvp.sql",
  );
  const probe = read(
    "tests/security/synthetic-public-fixture-quarantine-remote-probe.sql",
  );

  it("quarantines current synthetic Business and Professional rows without generated IDs", () => {
    expect(migration).toContain("COALESCE(category, '') NOT IN ('educacao', 'education')");
    expect(migration).toContain("SET status = 'inactive'");
    expect(migration).toContain("visibility = 'private'::public.professional_profile_visibility");
    expect(migration).toContain("is_accepting_clients = false");
    expect(migration).toContain("SET is_public = false");
    expect(migration).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{27,}/i);
  });

  it("keeps only the original admin personal profile and active school Business profiles public", () => {
    expect(profileMigration).toContain("lower(COALESCE(profile.handle::text, '')) = 'washingtonmsdj'");
    expect(profileMigration).toContain("user_role.role = 'admin'");
    expect(profileMigration).toContain("business.category IN ('educacao', 'education')");
    expect(profileMigration).toContain("business.status = 'active'");
    expect(profileMigration).toContain("profile_type IN ('professional', 'driver')");
    expect(profileMigration).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{27,}/i);
  });

  it("keeps schools in Business without activating the Education vertical", () => {
    expect(launchScope).toContain('education: isProductModuleEnabled("education")');
    // BUSINESS_CATEGORY_SURFACES={} saiu: verticais de Business agora derivam
    // do registry de módulos, e education segue pausada nele.
    expect(businessVerticalScope).toContain(
      "VERTICAL_KEYS.filter((vertical) => isProductModuleEnabled(vertical))",
    );
    expect(productModuleRegistry).toContain(
      'education: {\n    status: "paused",',
    );
  });

  it("keeps the remote proof data-agnostic and rollback-only", () => {
    expect(probe).toContain("BEGIN;");
    expect(probe).toContain("SET LOCAL ROLE anon;");
    expect(probe).toContain("ROLLBACK;");
    expect(probe).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{27,}/i);
  });
});
