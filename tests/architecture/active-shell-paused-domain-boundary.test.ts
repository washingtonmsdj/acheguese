import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("active shell paused-domain boundary", () => {
  const appShell = read("src/app/components/AppLayoutSidebar.tsx");
  const pageHeader = read("src/app/components/navigation/AppPageHeader.tsx");
  const appUrls = read("src/core/routing/hooks/useAppUrls.ts");
  const notificationRoutes = read(
    "src/core/notifications/routes/notificationRoutes.ts",
  );

  it("keeps paused route families out of active shell behavior", () => {
    for (const forbidden of [
      "MODULE_SLUGS.community",
      "MODULE_SLUGS.services",
      "MODULE_SLUGS.gastronomy",
      "isCommunityRouteSuffixSegment",
      "isCommunityPublicLandingRoute",
      "isCommunityAliasPublicRoute",
      "isShortCommunityRoute",
      "isProfessionalPublicRoute",
      "isGastronomyOrderTrackingRoute",
      'pathSegments[0] === "grupos"',
    ]) {
      expect(appShell).not.toContain(forbidden);
    }

    expect(appShell).toContain("MODULE_SLUGS.business");
    expect(appShell).toContain("MODULE_SLUGS.search");
    expect(appShell).toContain("const MESSAGING_INBOX_PATH = messagingRoutes.inbox();");
    expect(appShell).toContain("pathname.startsWith(`${MESSAGING_INBOX_PATH}/`)");
    expect(appShell).not.toContain('pathSegments[0] === "mensagens"');
    // A classificação do shell vive no SSOT territoryVivoShell (a11y A1);
    // a rota de conta continua reconhecida lá, não inline no shell.
    const shellClassification = read(
      "src/core/routing/utils/territoryVivoShell.ts",
    );
    expect(shellClassification).toContain('pathSegments[0] === "conta"');
    expect(appShell).toContain("classifyTerritorialShellPath(pathname)");
  });

  it("derives active navigation hrefs from canonical route owners", () => {
    expect(notificationRoutes).toContain('inbox: () => "/notificacoes"');
    expect(appUrls).toContain("notifications: notificationRoutes.inbox()");
    expect(appUrls).not.toContain("notifications: '/notificacoes'");
  });

  it("keeps the page header limited to active destinations", () => {
    expect(pageHeader).toContain('isPlatformCapabilityEnabled("notifications")');
    expect(pageHeader).toContain('isPlatformCapabilityEnabled("messaging")');
    expect(pageHeader).toContain("to={appUrls.notifications}");
    for (const paused of [
      "@/modules/",
      "@/core/community-feed",
      "@/core/mobility",
      "LAUNCH_URLS.community",
      "@/app/config/launchScope",
    ]) {
      expect(pageHeader).not.toContain(paused);
    }
  });
});
