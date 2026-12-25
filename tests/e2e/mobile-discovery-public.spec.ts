import { expect, test } from "@playwright/test";
import {
  DEFAULT_MOBILE_VIEWPORT,
  expectMobilePublicSurface,
  expectNoHorizontalOverflow,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Celular (360x800) nas superfícies públicas de descoberta (/mapa,
// /perto-de-mim, /como-funciona), país e não encontrado (/br e a rota
// curinga) e resolução (/q/:token e /u/:username). Sem backend, cada
// rota assenta no estado honesto e nenhuma pode ter rolagem lateral.
test.describe("mobile public surfaces (ondas 9-12 routes at 360px)", () => {
  test.setTimeout(300_000);

  test("/mapa em 360px renders the map shell without horizontal overflow", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/mapa",
      expectedUrlPart: "/mapa",
      readyPattern: /Buscar no mapa|lugares|Mapa/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", { name: "Mapa", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/perto-de-mim em 360px offers address and GPS entry", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/perto-de-mim",
      expectedUrlPart: "/perto-de-mim",
      readyPattern: /Onde você quer buscar\?/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("button", { name: "Buscar", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("button", { name: /Usar minha localização/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/como-funciona em 360px explains the product in public copy", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/como-funciona",
      expectedUrlPart: "/como-funciona",
      readyPattern: /Primeiro você olha\./i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", {
        name: "Como funciona",
          exact: true,
      }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/br em 360px renders the country landing with the honest empty state", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/br",
      expectedUrlPart: "/br",
      readyPattern: /Ainda não há estado no ar|Não foi possível carregar os estados/i,
      mainSelector: "main",
    });
  });

  test("unknown route em 360px renders the not-found page with a way back home", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/rota-que-nao-existe-onda13",
      expectedUrlPart: "/rota-que-nao-existe-onda13",
      readyPattern: /Página não encontrada/i,
      mainSelector: "main",
    });
    await expect(
      page.getByRole("link", { name: /Voltar para o início/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/q em 360px renders the invalid-QR error state without overflow", async ({
    page,
  }) => {
    await page.setViewportSize(DEFAULT_MOBILE_VIEWPORT);
    await openPublicRoute(page, "/q/token-inexistente-onda13", {
      dismissConsent: true,
    });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/QR Code inválido|Ainda não conseguimos verificar/i);
    await expect(
      page.getByRole("link", { name: /Voltar para o início/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalOverflow(page, DEFAULT_MOBILE_VIEWPORT.width);
  });

  test("/u em 360px renders the load-error state, never a fake 404, without overflow", async ({
    page,
  }) => {
    await page.setViewportSize(DEFAULT_MOBILE_VIEWPORT);
    await openPublicRoute(page, "/u/usuario-inexistente-onda13", {
      dismissConsent: true,
    });

    // Sem backend a consulta falha e o estado assentado é o de erro
    // (onda 11): declarar "não encontrado" sem consultar seria um
    // 404 fingido — a ausência segue travada no mobile.
    await expect
      .poll(async () => readBodyText(page), { timeout: 180_000 })
      .toMatch(/Não foi possível carregar o perfil/i);
    const text = await readBodyText(page);
    expect(text).not.toMatch(/Perfil não encontrado/i);
    await expect(
      page.getByRole("button", { name: /Tentar novamente/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalOverflow(page, DEFAULT_MOBILE_VIEWPORT.width);
  });
});
