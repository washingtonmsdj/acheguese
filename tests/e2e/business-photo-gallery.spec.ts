import { expect, test } from "@playwright/test";
import { E2E_BUSINESS, installBusinessRouteFixtures } from "./support/businessRouteFixtures";

const photos = Array.from({ length: 5 }, (_, index) => {
  const label = `Foto de teste ${index + 1}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960"><rect width="1280" height="960" fill="#2a5146"/><text x="50%" y="50%" font-family="sans-serif" font-size="70" text-anchor="middle" fill="white">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
});

test.setTimeout(120_000);
// Local Forge E2E can use the already installed system Chrome when the bundled
// Playwright Chromium is absent; CI keeps Playwright's default browser.
if (process.env.FORGE_E2E_SYSTEM_CHROME === "1") {
  test.use({ channel: "chrome" });
}

test("galeria de empresa: cinco fotos, teclado e toque no celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installBusinessRouteFixtures(page, { photos });
  await page.goto(E2E_BUSINESS.publicPath);

  const gallery = page.locator("#fotos");
  await expect(gallery).toBeVisible();
  await expect(gallery.getByRole("button", { name: /^Ampliar foto/ })).toHaveCount(4);
  await gallery.getByRole("button", { name: "Ver todas as 5 fotos" }).click();

  const dialog = page.getByTestId("business-photo-dialog");
  const counter = page.getByTestId("business-photo-counter");
  await expect(dialog).toBeVisible();
  await expect(counter).toHaveText("1 / 5");
  await dialog.getByTestId("business-photo-next").click();
  await expect(counter).toHaveText("2 / 5");

  await page.keyboard.press("ArrowLeft");
  await expect(counter).toHaveText("1 / 5");

  const initial = dialog.getByRole("img", { name: `${E2E_BUSINESS.name}, foto 1 de 5` });
  await initial.evaluate((image) => {
    const touchAt = (x: number) => new Touch({ identifier: 7, target: image, clientX: x, clientY: 150 });
    const begin = touchAt(280);
    const end = touchAt(95);
    image.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [begin], changedTouches: [begin] }));
    image.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], changedTouches: [end] }));
  });
  await expect(counter).toHaveText("2 / 5");

  // Um gesto predominantemente vertical não pode trocar a foto.
  const currentPhoto = dialog.getByRole("img", { name: /foto 2 de 5$/ });
  await currentPhoto.evaluate((image) => {
    const start = new Touch({ identifier: 8, target: image, clientX: 260, clientY: 100 });
    const end = new Touch({ identifier: 8, target: image, clientX: 180, clientY: 350 });
    image.dispatchEvent(new TouchEvent("touchstart", {
      bubbles: true, cancelable: true, touches: [start], changedTouches: [start],
    }));
    image.dispatchEvent(new TouchEvent("touchend", {
      bubbles: true, cancelable: true, touches: [], changedTouches: [end],
    }));
  });
  await expect(counter).toHaveText("2 / 5");

  await dialog.getByRole("button", { name: "Ver foto 5" }).click();
  await expect(counter).toHaveText("5 / 5");
  await expect(dialog.getByRole("button", { name: "Ver foto 5" }))
    .toHaveAttribute("aria-pressed", "true");

  await page.screenshot({ path: "test-results/forge-business-gallery-mobile.png", fullPage: false });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});

test("galeria de empresa: foto cinco, navegação e apresentação desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await installBusinessRouteFixtures(page, { photos });
  await page.goto(E2E_BUSINESS.publicPath);

  const gallery = page.locator("#fotos");
  await expect(gallery).toBeVisible();
  await gallery.getByRole("button", { name: "Ampliar foto 3 de 5" }).click();

  const dialog = page.getByTestId("business-photo-dialog");
  const counter = page.getByTestId("business-photo-counter");
  await expect(dialog).toBeVisible();
  await expect(counter).toHaveText("3 / 5");
  await page.keyboard.press("ArrowRight");
  await expect(counter).toHaveText("4 / 5");
  await dialog.getByTestId("business-photo-next").click();
  await expect(counter).toHaveText("5 / 5");
  // A última imagem deve retornar à primeira, sem perder o estado do modal.
  await dialog.getByTestId("business-photo-next").click();
  await expect(counter).toHaveText("1 / 5");
  await dialog.getByTestId("business-photo-previous").click();
  await expect(counter).toHaveText("5 / 5");

  const image = dialog.getByRole("img", { name: `${E2E_BUSINESS.name}, foto 5 de 5` });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/forge-business-gallery-desktop.png", fullPage: false });

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
