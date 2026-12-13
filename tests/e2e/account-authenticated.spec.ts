import { expect, test, type Page } from "@playwright/test";
import {
  bootstrapFixtureSession,
  bootstrapProtectedPreviewAccess,
  ensureFixtureCurrentTermsAcceptance,
  hasE2EUserCredentials,
  requireE2EUserCredentials,
} from "./helpers/auth";
import { logRuntimeBootstrapDiagnostics } from "./helpers/bootstrapDiagnostics";

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844, navigation: "mobile" },
  { name: "tablet", width: 820, height: 1000, navigation: "tablet" },
  { name: "desktop", width: 1440, height: 1000, navigation: "desktop" },
] as const;

const ACCOUNT_ROUTES = [
  { path: "/conta", expected: /\/conta(?:\?|$)/, heading: /^Minha conta$/ },
  {
    path: "/conta/preferencias",
    expected: /\/conta\/preferencias(?:\?|$)/,
    heading: /Preferências do aplicativo/i,
  },
  {
    path: "/conta/enderecos",
    expected: /\/conta\/enderecos(?:\?|$)/,
    heading: /Endereços e território/i,
  },
  {
    path: "/conta/seguranca",
    expected: /\/conta\/seguranca(?:\?|$)/,
    heading: /Senha e segurança/i,
  },
] as const;

test.setTimeout(180_000);

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(
    dimensions.clientWidth + 1,
  );
}

function isRecoverableSupabaseTransportError(detail: string): boolean {
  return /Failed to fetch/i.test(detail) && detail.includes("vendor-supabase-");
}

function isTurnstileDataUrlCspProbe(
  detail: string,
  sourceUrl: string,
): boolean {
  if (
    !detail.includes("data:,") ||
    !/Content Security Policy|Refused to connect/i.test(detail)
  ) {
    return false;
  }

  const challengePolicyInMessage =
    detail.includes("challenges.cloudflare.com") ||
    detail.includes("cloudflarecaptcha.com");

  let challengeFrameSource = false;
  try {
    const hostname = new URL(sourceUrl).hostname;
    challengeFrameSource =
      hostname === "challenges.cloudflare.com" ||
      hostname.endsWith(".challenges.cloudflare.com") ||
      hostname.endsWith(".cloudflarecaptcha.com");
  } catch {
    challengeFrameSource = false;
  }

  return challengePolicyInMessage || challengeFrameSource;
}

test.describe("Conta autenticada — fixture remota determinística", () => {
  test.skip(
    !hasE2EUserCredentials(),
    "E2E autenticado exige E2E_USER_EMAIL/E2E_USER_PASSWORD; nenhum segredo padrão é inventado.",
  );

  for (const viewport of VIEWPORTS) {
    test(`${viewport.name}: login, Conta, rotas privadas e logout`, async ({
      page,
    }, testInfo) => {
      const credentials = requireE2EUserCredentials();
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      const recoverableSupabaseTransportErrors: string[] = [];
      const networkErrors: string[] = [];
      let sawTurnstileDataUrlCspProbe = false;

      page.on("console", (message) => {
        const detail = message.text();
        const sourceUrl = message.location().url;
        const isTurnstileConsoleNoise = detail.includes(
          "font-size:0;color:transparent",
        );
        const isBlockedAdSenseProbe = detail.includes("csi.gstatic.com/csi");
        const isTurnstileDataProbe = isTurnstileDataUrlCspProbe(
          detail,
          sourceUrl,
        );
        if (isTurnstileDataProbe) {
          sawTurnstileDataUrlCspProbe = true;
        }
        const isTurnstileDataProbeCompanion =
          sawTurnstileDataUrlCspProbe &&
          detail.startsWith("Fetch API cannot load data:,") &&
          /Content Security Policy|Refused to connect/i.test(detail);

        if (
          message.type() === "error" &&
          !isTurnstileConsoleNoise &&
          !isBlockedAdSenseProbe &&
          !isTurnstileDataProbe &&
          !isTurnstileDataProbeCompanion
        ) {
          if (isRecoverableSupabaseTransportError(detail)) {
            recoverableSupabaseTransportErrors.push(
              `console: ${detail}`,
            );
            return;
          }

          consoleErrors.push(detail);
        }
      });
      page.on("pageerror", (error) => {
        const detail = `${error.name}: ${error.message}\n${error.stack ?? ""}`;

        if (isRecoverableSupabaseTransportError(detail)) {
          recoverableSupabaseTransportErrors.push(
            `pageerror: ${detail}`,
          );
          return;
        }

        pageErrors.push(error.message);
      });
      page.on("response", async (response) => {
        const status = response.status();
        const url = response.url();

        if (status >= 500) {
          networkErrors.push(`${status} ${url}`);
          return;
        }

        if (status >= 400 && url.includes("/functions/v1/role-rpc")) {
          let detail = "";
          try {
            detail = (await response.text()).trim().slice(0, 1_000);
          } catch {
            // Preserve the status + URL evidence even if the response body is unavailable.
          }
          networkErrors.push(
            detail ? `${status} ${url} :: ${detail}` : `${status} ${url}`,
          );
        }
      });
      page.on("requestfailed", (request) => {
        const reason = request.failure()?.errorText ?? "request failed";
        const isTurnstileChallengeProbe =
          request.url().includes(".challenges.cloudflare.com/") &&
          reason.includes("ERR_NAME_NOT_RESOLVED");
        if (!reason.includes("ERR_ABORTED") && !isTurnstileChallengeProbe) {
          networkErrors.push(`${reason} ${request.url()}`);
        }
      });

      await page.setViewportSize(viewport);
      await page.context().clearCookies();
      await bootstrapProtectedPreviewAccess(page);
      await page.goto("/conta", { waitUntil: "domcontentloaded" });
      try {
        await expect(page).toHaveURL(/\/login\?redirect=%2Fconta$/, {
          timeout: 30_000,
        });
      } catch (error) {
        await logRuntimeBootstrapDiagnostics(page, `account-${viewport.name}`, {
          consoleErrors,
          pageErrors,
          networkErrors,
        });
        throw error;
      }
      await expect(page.locator("#login-identifier")).toBeVisible({
        timeout: 30_000,
      });
      const client = await bootstrapFixtureSession(
        page,
        credentials.email,
        credentials.password,
      );
      await ensureFixtureCurrentTermsAcceptance(client);
      await page.goto("/conta", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/conta(?:\?|$)/, { timeout: 30_000 });

      for (const route of ACCOUNT_ROUTES) {
        await test.step(`abre ${route.path} sem mutation destrutiva`, async () => {
          await page.goto(route.path, { waitUntil: "domcontentloaded" });
          await expect(page).toHaveURL(route.expected, { timeout: 30_000 });
          await expect(page.locator("main").first()).toBeVisible({
            timeout: 30_000,
          });
          await expect(
            page.getByRole("heading", { name: route.heading }).first(),
          ).toBeVisible({ timeout: 30_000 });
          await expect(page.locator("body")).not.toContainText(
            /não foi possível carregar/i,
          );
          await expectNoHorizontalOverflow(page);
        });
      }

      await test.step("Meus perfis preserva o acesso à Central canônica", async () => {
        await page.goto("/conta?section=profiles", { waitUntil: "domcontentloaded" });
        await expect(
          page.getByRole("heading", { name: "Meus perfis" }).first(),
        ).toBeVisible({ timeout: 30_000 });
        await page.getByText("Recursos adicionais da conta", { exact: true }).click();
        await expect(
          page.getByRole("heading", { name: "Empresas e vínculos" }),
        ).toBeVisible({ timeout: 30_000 });
        await page.getByRole("button", { name: "Abrir Central" }).click();
        await expect(page).toHaveURL(/\/central\/empresas(?:\?|$)/, {
          timeout: 30_000,
        });
        await expect(
          page.getByRole("heading", { name: "Minhas empresas", exact: true }).first(),
        ).toBeVisible({ timeout: 30_000 });
        try {
          await expect(page.locator("body")).not.toContainText(
            /não foi possível carregar/i,
          );
        } catch (error) {
          await logRuntimeBootstrapDiagnostics(page, "central-" + viewport.name, {
            consoleErrors,
            pageErrors,
            networkErrors,
          });
          throw error;
        }
        await page.goto("/conta", { waitUntil: "domcontentloaded" });
      });

      await page.goto("/conta", { waitUntil: "domcontentloaded" });
      await expect(
        page.getByRole("heading", { name: "Minha conta", exact: true }).first(),
      ).toBeVisible({ timeout: 30_000 });
      const visibleNavigation = page.locator(
        `[data-territory-navigation="${viewport.navigation}"]:visible`,
      );

      if (viewport.navigation === "mobile") {
        await expect(visibleNavigation).toHaveCount(1);
        const accountItem = visibleNavigation.locator(
          '[data-bottom-nav-item="conta"]',
        );
        const accountBox = await accountItem.boundingBox();
        expect(accountBox?.height ?? 0).toBeGreaterThanOrEqual(44);

        const searchLabel = visibleNavigation
          .locator('[data-bottom-nav-item="busca"] span')
          .last();
        const searchFits = await searchLabel.evaluate(
          (element) => element.scrollWidth <= element.clientWidth + 1,
        );
        expect(searchFits).toBe(true);
      } else {
        // The account settings shell owns tablet/desktop navigation and hides
        // the global TerritoryAdaptiveNavigation to avoid duplicate sidebars.
        await expect(visibleNavigation).toHaveCount(0);
        if (viewport.navigation === "desktop") {
          await expect(
            page.getByRole("navigation", { name: "Configurações da conta" }),
          ).toBeVisible();
        } else {
          await expect(
            page.locator('a[aria-label="Achegue-se — início"]:visible'),
          ).toHaveCount(1);
        }
      }

      await expect(
        page.getByRole("navigation", { name: /seções do perfil/i }),
      ).toHaveCount(0);

      await testInfo.attach(`conta-${viewport.name}`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });

      if (recoverableSupabaseTransportErrors.length > 0) {
        await testInfo.attach(`conta-${viewport.name}-recoverable-supabase-transport.json`, {
          body: Buffer.from(
            JSON.stringify(recoverableSupabaseTransportErrors, null, 2),
            "utf8",
          ),
          contentType: "application/json",
        });
      }

      // Keep structured network evidence first: this caught the stale remote
      // role-rpc UUID validator instead of hiding it behind Chromium's generic
      // "Failed to load resource" console message.
      expect(networkErrors, networkErrors.join("\n")).toEqual([]);
      expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);

      await page.goto("/central", { waitUntil: "domcontentloaded" });
      const accountMenu = page.getByRole("button", {
        name: "Sair da conta",
      });
      await expect(accountMenu).toBeVisible({ timeout: 30_000 });
      await accountMenu.click();
      await expect(page).toHaveURL(/\/login(?:\?|$)/, { timeout: 30_000 });

      await page.goto("/conta", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/login\?redirect=%2Fconta$/, {
        timeout: 30_000,
      });

      expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    });
  }
});
