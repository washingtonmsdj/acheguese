import { expect, test } from "@playwright/test";
import {
  expectRouteReady,
  openPublicRoute,
} from "./support/publicRouteAssertions";

// Onda E2E 10: superfícies públicas de país e de não-encontrado, que
// nenhuma spec pública da lane visitava — /br (CountryLandingPage),
// /brasil (BrasilShowcasePage) e a rota curinga (NotFound). A lane de
// SEO provou só o head de /br (ondas 24/25); o corpo renderizado e o
// comportamento de navegação nunca foram travados.
//
// Contratos medidos na sonda da onda (Chromium real contra o preview,
// sem backend):
// - /br resolve dentro do AppLayout com main#main-content e, sem
//   backend, o estado honesto é "Nenhum estado disponível no momento"
//   — a página NÃO inventa estados ativos.
// - /brasil é a vitrine nacional gateada (useBrasilShowcaseAdminAccess):
//   o visitante anônimo é levado pra raiz pública "/" e vê a home do
//   território ativo — nunca a vitrine nem uma tela de erro.
// - Uma rota inexistente cai no NotFound do AppLayout com a cópia
//   própria ("Página não encontrada") e a saída "Voltar para o início".
test.describe("country and not-found public routes", () => {
  test.setTimeout(180_000);

  test("/br renders the country landing with the honest empty state", async ({
    page,
  }) => {
    await openPublicRoute(page, "/br", { dismissConsent: true });

    await expectRouteReady(page, {
      expectedUrlPart: "/br",
      readyPattern: /Nenhum estado disponível no momento/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", { name: "Brasil", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Em breve novas regiões/i)).toBeVisible({
      timeout: 30_000,
    });
  });

  test("/brasil sends the anonymous visitor to the public home", async ({
    page,
  }) => {
    await openPublicRoute(page, "/brasil", { dismissConsent: true });

    // A vitrine nacional exige acesso (admin); sem sessão, o destino
    // honesto é a raiz pública com a home do território ativo.
    await expect
      .poll(() => new URL(page.url()).pathname, { timeout: 60_000 })
      .toBe("/");
    await expectRouteReady(page, {
      readyPattern: /A praça digital do seu bairro/i,
    });
  });

  test("unknown route renders the not-found page with a way back home", async ({
    page,
  }) => {
    await openPublicRoute(page, "/rota-que-nao-existe-onda10", {
      dismissConsent: true,
    });

    await expectRouteReady(page, {
      expectedUrlPart: "/rota-que-nao-existe-onda10",
      readyPattern: /Página não encontrada/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("link", { name: /Voltar para o início/i }),
    ).toBeVisible({ timeout: 30_000 });
  });
});
