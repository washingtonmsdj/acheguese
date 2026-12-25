import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8").replace(/^\s*(?:\/\/|\*).*$/gm, "");

const appShell = read("src/app/components/AppLayoutSidebar.tsx");
const appRoutes = read("src/app/routes/sections/AppLayoutRoutes.tsx");
const rootRoutes = read("src/app/routes/AppRoutes.tsx");
const protectedRoute = read("src/core/routing/components/ProtectedRoute.tsx");
const messagingPage = read("src/modules/messaging/pages/MensagensPage.tsx");
const publicInfoShell = read("src/app/components/public/PublicInfoPageShell.tsx");

describe("main landmark ownership SSOT", () => {
  it("never makes the frame a landmark: the page owns <main>", () => {
    expect(appShell).not.toMatch(/<main\b/);
    expect(appShell).toContain(
      "const MESSAGING_INBOX_PATH = messagingRoutes.inbox();",
    );
    expect(appRoutes).toContain("path={messagingRoutes.inbox()}");
  });

  it("keeps the legal pages on public root routes, outside the app frame", () => {
    for (const routeOwner of [
      "TERMS_OF_SERVICE_PATH",
      "PRIVACY_POLICY_PATH",
      "DATA_PROTECTION_CONTACT_PATH",
    ]) {
      expect(rootRoutes, routeOwner).toContain(`path={${routeOwner}}`);
    }
    expect(appRoutes).not.toMatch(/path=["']\/(?:termos|privacidade|dpo)["']/);
    expect(publicInfoShell).toContain('<main id="main-content" tabIndex={-1}>');
  });

  it("keeps protected Messaging with exactly one main owner during access gates", () => {
    expect(protectedRoute).toContain(
      "const MESSAGING_INBOX_PATH = messagingRoutes.inbox();",
    );
    expect(protectedRoute).toContain("const protectedRouteOwnsMainLandmark =");
    expect(protectedRoute).toContain(
      'const LoadingElement = ownsMainLandmark ? "main" : "div";',
    );
    expect(protectedRoute).toContain(
      'id={ownsMainLandmark ? "main-content" : undefined}',
    );
    expect(protectedRoute).not.toMatch(/["']\/mensagens(?:\/|["'])/);
    expect(appShell).toContain(
      "pathname.startsWith(`${MESSAGING_INBOX_PATH}/`) && pathSegments.length >= 3",
    );
  });

  it("keeps the inbox as the loaded main landmark owner", () => {
    expect(messagingPage).toContain('data-page="messaging-inbox"');
    expect(messagingPage.match(/id="main-content"/g)?.length).toBe(1);
  });
});
