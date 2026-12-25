import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { isLaunchSurfaceEnabled } from "@/app/config/launchScope";

const currentDir = resolve(fileURLToPath(import.meta.url), "..");
const repoRoot = resolve(currentDir, "../../../..");

function readProjectFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("community launch scope routing", () => {
  it("keeps community surfaces paused until formal reactivation", () => {
    expect(isLaunchSurfaceEnabled("community")).toBe(false);
    expect(isLaunchSurfaceEnabled("communityAlerts")).toBe(false);
    expect(isLaunchSurfaceEnabled("communityIssues")).toBe(false);
  });

  it("derives community alerts/issues activation from the module registry, with no parallel env flag", async () => {
    // alertConfig vive em core/community/* (fronteira transversal): a
    // projecao e provada pela fonte, sem import direto de src/app.
    const alertConfigSource = readProjectFile(
      "src/core/community/alerts/config/alertConfig.ts",
    );
    expect(alertConfigSource).toContain(
      'isLaunchSurfaceEnabled("communityAlerts")',
    );
    const COMMUNITY_ALERTS_ENABLED = isLaunchSurfaceEnabled("communityAlerts");
    const { COMMUNITY_ISSUES_ENABLED } = await import(
      "@/core/community-issues/config/issueConfig"
    );

    // Unpause derives from the registry only: the config constants are the
    // launch-scope projection, never a second source of truth.
    expect(COMMUNITY_ALERTS_ENABLED).toBe(
      isLaunchSurfaceEnabled("communityAlerts"),
    );
    expect(COMMUNITY_ISSUES_ENABLED).toBe(
      isLaunchSurfaceEnabled("communityIssues"),
    );
    expect(COMMUNITY_ALERTS_ENABLED).toBe(false);
    expect(COMMUNITY_ISSUES_ENABLED).toBe(false);

    for (const envFile of [
      ".env.production",
      ".env.example",
      ".env.local.example",
    ]) {
      const env = readProjectFile(envFile);
      expect(env).not.toMatch(/^VITE_FEATURE_COMMUNITY_ALERTS=/m);
      expect(env).not.toMatch(/^VITE_FEATURE_COMMUNITY_ISSUES=/m);
      expect(env).not.toMatch(/^VITE_FEATURE_COMMUNITY_LEADERBOARD=/m);
    }
  });

  it("keeps paused community routes outside the active public tree", () => {
    const routesSource = readProjectFile(
      "src/app/routes/sections/AppLayoutRoutes.tsx",
    );
    const activeLazySource = readProjectFile(
      "src/app/routes/activeLazyImports.ts",
    );

    expect(
      existsSync(
        resolve(repoRoot, "src/app/routes/sections/CommunityTerritoryRoutes.tsx"),
      ),
    ).toBe(false);

    for (const forbidden of [
      'path="/alertas"',
      'path="/problemas"',
      'path="/recomendacoes',
      'path="/achados-perdidos',
      "CommunityTerritoryRoutes",
      "TerritorialCommunityPage",
      "TerritorialCommunityIssuesPage",
      "CommunityPersistentPortalLayout",
      "CommunityAliasRoute",
      "@/modules/community-",
      "@/core/community-",
    ]) {
      expect(routesSource).not.toContain(forbidden);
      expect(activeLazySource).not.toContain(forbidden);
    }

    expect(routesSource).toContain(
      '<Route path="*" element={<P.NotFound />} />',
    );
  });
});
