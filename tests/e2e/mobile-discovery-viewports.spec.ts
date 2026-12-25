import { expect, test } from "@playwright/test";
import {
  expectMobilePublicSurface,
  expectNoHorizontalOverflow,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// As mesmas superfícies públicas de mobile-discovery-public em 320x800
// (aparelho estreito, onde a rolagem lateral aparece primeiro) e
// 768x1024 (fronteira em que o layout troca de regime).
const VIEWPORTS = [
  { width: 320, height: 800 },
  { width: 768, height: 1024 },
] as const;

for (const viewport of VIEWPORTS) {
  const label = `${viewport.width}px`;

  test.describe(`mobile public surfaces (ondas 9-12 routes at ${label})`, () => {
    test.setTimeout(300_000);

    test(`/mapa em ${label} renders the map shell without horizontal overflow`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/mapa",
        expectedUrlPart: "/mapa",
        readyPattern: /Buscar no mapa|lugares|Mapa/i,
        mainSelector: "main#main-content",
        viewport,
      });
      await expect(
        page.getByRole("heading", { name: "Mapa", exact: true }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/perto-de-mim em ${label} offers address and GPS entry`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/perto-de-mim",
        expectedUrlPart: "/perto-de-mim",
        readyPattern: /Onde você quer buscar\?/i,
        mainSelector: "main#main-content",
        viewport,
      });
      await expect(
        page.getByRole("button", { name: "Buscar", exact: true }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.getByRole("button", { name: /Usar minha localização/i }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/como-funciona em ${label} explains the product in public copy`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/como-funciona",
        expectedUrlPart: "/como-funciona",
        readyPattern: /Primeiro você olha\./i,
        mainSelector: "main#main-content",
        viewport,
      });
      await expect(
        page.getByRole("heading", {
          name: "Como funciona",
          exact: true,
        }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/br em ${label} renders the country landing with the honest empty state`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/br",
        expectedUrlPart: "/br",
        readyPattern: /Ainda não há estado no ar|Não foi possível carregar os estados/i,
        mainSelector: "main",
        viewport,
      });
    });

    test(`unknown route em ${label} renders the not-found page with a way back home`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/rota-que-nao-existe-onda14",
        expectedUrlPart: "/rota-que-nao-existe-onda14",
        readyPattern: /Página não encontrada/i,
        mainSelector: "main",
        viewport,
      });
      await expect(
        page.getByRole("link", { name: /Voltar para o início/i }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/q em ${label} renders the invalid-QR error state without overflow`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openPublicRoute(page, "/q/token-inexistente-onda14", {
        dismissConsent: true,
      });

      await expect
        .poll(async () => readBodyText(page), { timeout: 120_000 })
        .toMatch(/QR Code inválido|Ainda não conseguimos verificar/i);
      await expect(
        page.getByRole("link", { name: /Voltar para o início/i }),
      ).toBeVisible({ timeout: 30_000 });
      await expectNoHorizontalOverflow(page, viewport.width);
    });

    test(`/u em ${label} renders the load-error state, never a fake 404, without overflow`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openPublicRoute(page, "/u/usuario-inexistente-onda14", {
        dismissConsent: true,
      });

      // Sem backend a consulta falha e o estado assentado é o de erro
      // (onda 11): declarar "não encontrado" sem consultar seria um
      // 404 fingido — a ausência segue travada em 320/768px.
      await expect
        .poll(async () => readBodyText(page), { timeout: 180_000 })
        .toMatch(/Não foi possível carregar o perfil/i);
      const text = await readBodyText(page);
      expect(text).not.toMatch(/Perfil não encontrado/i);
      await expect(
        page.getByRole("button", { name: /Tentar novamente/i }),
      ).toBeVisible({ timeout: 30_000 });
      await expectNoHorizontalOverflow(page, viewport.width);
    });
  });
}
