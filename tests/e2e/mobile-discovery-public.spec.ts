import { expect, test } from "@playwright/test";
import {
  DEFAULT_MOBILE_VIEWPORT,
  expectMobilePublicSurface,
  expectNoHorizontalOverflow,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 13: rodada mobile (360x800, DEFAULT_MOBILE_VIEWPORT) das
// superfícies públicas que as ondas 9-12 cobriram só em desktop —
// descoberta (/mapa, /perto-de-mim, /como-funciona, /status, onda 9),
// país e não-encontrado (/br e a rota curinga, onda 10), resolução
// (/q/:token e /u/:username, onda 11) e /offline-settings (onda 12).
// O mobile-core-layout já cobre /, login, cadastro, institucional e
// empresa em 360px; o mobile-territorial cobre cidade/comunidade.
// Esta spec fecha o restante da família pública sem backend.
//
// Contratos medidos na sonda da onda (Chromium real contra o
// preview, viewport 360x800, log e2e-onda13-run1-sonda.log):
// - As 9 rotas assentam no mesmo estado honesto do desktop e NENHUMA
//   tem overflow horizontal (scrollWidth = 360 = innerWidth medido
//   em todas) — a trava de overflow do expectMobilePublicSurface e o
//   expectNoHorizontalOverflow das rotas sem <main> guardam isso.
// - /perto-de-mim e a página 404 renderizam DOIS <main> em 360px
//   (o main#main-content do shell + um segundo main da página); a
//   spec prova o landmark do shell, sem fingir unicidade — a
//   divergência fica registrada no relatório da onda.
// - /q e /u seguem sem landmark <main> no estado assentado (como no
//   desktop, ondas 11/12): a prova é texto + overflow.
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
      readyPattern: /Primeiro você conhece\./i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", {
        name: /Primeiro você conhece\. Depois, encontra\./i,
      }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/status em 360px publishes the honest unpublished state", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/status",
      expectedUrlPart: "/status",
      // A StatusPage usa <main> sem o id main-content (registrado na
      // onda 9): a spec prova o landmark que existe.
      readyPattern: /Status da plataforma/i,
      mainSelector: "main",
    });
    await expect(
      page.getByText(/ainda não possui uma fonte pública dedicada/i),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/br em 360px renders the country landing with the honest empty state", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/br",
      expectedUrlPart: "/br",
      readyPattern: /Nenhum estado disponível no momento/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", { name: "Brasil", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("unknown route em 360px renders the not-found page with a way back home", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/rota-que-nao-existe-onda13",
      expectedUrlPart: "/rota-que-nao-existe-onda13",
      readyPattern: /Página não encontrada/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("link", { name: /Voltar para o início/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/offline-settings em 360px renders the offline shell with save still unreachable", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/offline-settings",
      expectedUrlPart: "/offline-settings",
      readyPattern: /Contatos, avisos e dados essenciais no aparelho/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", { name: "Modo offline", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    // O defeito da onda 12 vale igual no mobile: sem service worker
    // registrado no boot, "Salvar offline" nasce desabilitado e
    // nunca habilita numa visita fresca.
    await expect(
      page.getByRole("button", { name: /Salvar offline/i }),
    ).toBeDisabled({ timeout: 30_000 });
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
      .toMatch(/QR Code Inválido/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/QR Code não encontrado/i);
    await expect(
      page.getByRole("link", { name: /Voltar para página inicial/i }),
    ).toBeVisible({ timeout: 30_000 });
    // Página enxuta sem <main> (onda 11): a garantia mobile aqui é o
    // overflow, medido explicitamente.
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
