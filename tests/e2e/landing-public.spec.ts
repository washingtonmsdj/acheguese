import { expect, test } from "@playwright/test";
import {
  expectRouteReady,
  openPublicRoute,
  readTitle,
} from "./support/publicRouteAssertions";

// Início do portal e as entradas que ele abre, sem backend.
test.describe("public landing routes", () => {
  test.setTimeout(120_000);

  test("/ abre o portal do bairro com busca e título próprio", async ({ page }) => {
    await openPublicRoute(page, "/", { dismissConsent: true });
    await expectRouteReady(page, {
      readyPattern: /O seu bairro inteiro, em um só lugar/i,
    });
    await expect
      .poll(() => readTitle(page), { timeout: 30_000 })
      .toMatch(/^Nordeste de Amaralina, Salvador: .+ \| Achegue-se$/);
  });

  test("a busca do início leva ao comércio com o que foi digitado", async ({ page }) => {
    await openPublicRoute(page, "/", { dismissConsent: true });
    await page.getByPlaceholder("Farmácia, pizza, padaria…").fill("padaria");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/comercio\?q=padaria$/, { timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Comércio local", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("o portal do território abre a partir do início", async ({ page }) => {
    await openPublicRoute(page, "/", { dismissConsent: true });
    await page.getByRole("link", { name: "Entrar no Complexo" }).click();
    await expect(page).toHaveURL(
      /\/ba\/salvador\/complexo-do-nordeste-de-amaralina$/,
      { timeout: 30_000 },
    );
    await expectRouteReady(page, {
      readyPattern: /Complexo do Nordeste de Amaralina/i,
    });
  });
});
