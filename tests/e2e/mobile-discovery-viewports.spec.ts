import { expect, test } from "@playwright/test";
import {
  expectMobilePublicSurface,
  expectNoHorizontalOverflow,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 14: as mesmas 9 superfícies públicas da onda 13 (rodada
// mobile 360px) agora em 320x800 e 768x1024 — os dois viewports que
// o mobile-core-layout já usa pras rotas dele (raiz em 320px, rotas
// em 768px) e que faltavam pra esta família. 320px é a largura
// crítica de overflow (aparelhos estreitos) e 768px é a fronteira
// tablet onde o layout troca de regime.
//
// Contratos medidos na sonda da onda (Chromium real contra o
// preview, log e2e-onda14-run1-sonda.log): as 18 combinações
// (9 rotas x 2 viewports) assentam no mesmo estado honesto do
// desktop/360px e NENHUMA tem overflow horizontal (scrollWidth =
// innerWidth medido nas 18). Os landmarks repetem o 360px:
// /perto-de-mim e a 404 com dois <main>, /status com <main> sem o
// id, /q e /u sem <main> — divergências registradas desde as ondas
// 9/11/13, provadas aqui sem fingir unicidade nem landmark.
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
        readyPattern: /Explore o território/i,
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
        page.getByRole("button", { name: /Usar endereço/i }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.getByRole("button", { name: /Usar GPS/i }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/como-funciona em ${label} explains the product in public copy`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/como-funciona",
        expectedUrlPart: "/como-funciona",
        readyPattern: /Primeiro você conhece\./i,
        mainSelector: "main#main-content",
        viewport,
      });
      await expect(
        page.getByRole("heading", {
          name: /Primeiro você conhece\. Depois, encontra\./i,
        }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/status em ${label} publishes the honest unpublished state`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/status",
        expectedUrlPart: "/status",
        // A StatusPage usa <main> sem o id main-content (registrado na
        // onda 9): a spec prova o landmark que existe.
        readyPattern: /Status da plataforma/i,
        mainSelector: "main",
        viewport,
      });
      await expect(
        page.getByText(/ainda não possui uma fonte pública dedicada/i),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/br em ${label} renders the country landing with the honest empty state`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/br",
        expectedUrlPart: "/br",
        readyPattern: /Nenhum estado disponível no momento/i,
        mainSelector: "main#main-content",
        viewport,
      });
      await expect(
        page.getByRole("heading", { name: "Brasil", exact: true }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`unknown route em ${label} renders the not-found page with a way back home`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/rota-que-nao-existe-onda14",
        expectedUrlPart: "/rota-que-nao-existe-onda14",
        readyPattern: /Página não encontrada/i,
        mainSelector: "main#main-content",
        viewport,
      });
      await expect(
        page.getByRole("link", { name: /Voltar para o início/i }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/offline-settings em ${label} renders the offline shell with save still unreachable`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/offline-settings",
        expectedUrlPart: "/offline-settings",
        readyPattern: /Contatos, avisos e dados essenciais no aparelho/i,
        mainSelector: "main#main-content",
        viewport,
      });
      await expect(
        page.getByRole("heading", { name: "Modo offline", exact: true }),
      ).toBeVisible({ timeout: 30_000 });
      // O defeito da onda 12 vale igual em 320/768px: sem service
      // worker registrado no boot, "Salvar offline" nasce desabilitado
      // e nunca habilita numa visita fresca.
      await expect(
        page.getByRole("button", { name: /Salvar offline/i }),
      ).toBeDisabled({ timeout: 30_000 });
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
        .toMatch(/QR Code Inválido/i);
      const text = await readBodyText(page);
      expect(text).toMatch(/QR Code não encontrado/i);
      await expect(
        page.getByRole("link", { name: /Voltar para página inicial/i }),
      ).toBeVisible({ timeout: 30_000 });
      // Página enxuta sem <main> (onda 11): a garantia aqui é o
      // overflow, medido explicitamente.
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
