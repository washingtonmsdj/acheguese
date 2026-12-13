import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
  readRobots,
} from "./support/publicRouteAssertions";

// Onda E2E 17: a jornada do redirect /cadastro/primeiro-acesso —
// o achado vizinho medido na sonda da onda 16 e reconfirmado na
// sonda desta onda (desktop e 360x800, log
// e2e-onda17-run1-sonda.log). A página de destino
// (/cadastro/confirmacao) já tinha cobertura de corpo com estado
// semeado (auth-email-confirmation); o que faltava era travar o
// redirect em si numa visita fresca, sem inscrição pendente
// neste navegador:
//
// - A visita a /cadastro/primeiro-acesso REDIRECIONA pra
//   /cadastro/confirmacao (a URL final é a da confirmação — sem
//   pendência, não há primeiro acesso a completar).
// - O estado assentado é o honesto da confirmação sem pendência:
//   "Vamos localizar sua inscrição." + "O e-mail pendente não
//   está disponível neste navegador. Reinicie o cadastro para
//   informar o endereço correto, ou entre se você já confirmou
//   a conta." + as saídas "Voltar para criar conta" e "Já
//   confirmei — entrar". Nada de fingir uma pendência que este
//   navegador não tem.
// - Head da confirmação: robots "noindex, nofollow" (medido) e
//   main#main-content ÚNICO (contagem 1, medido) — aqui a
//   unicidade é o contrato real, diferente das superfícies com
//   landmark duplicado registrado.
// - No mobile (360x800) o mesmo estado assenta sem overflow
//   horizontal (scrollWidth = 360 medido).
async function expectFirstAccessRedirect(page: import("@playwright/test").Page) {
  await openPublicRoute(page, "/cadastro/primeiro-acesso", {
    dismissConsent: true,
  });

  await expect
    .poll(() => page.url(), { timeout: 120_000 })
    .toMatch(/\/cadastro\/confirmacao$/);
  await expect
    .poll(async () => readBodyText(page), { timeout: 120_000 })
    .toMatch(/O e-mail pendente não está disponível neste navegador/i);

  const text = await readBodyText(page);
  expect(text).toMatch(
    /Reinicie o cadastro para informar o endereço correto/i,
  );
  // Sem pendência neste navegador, nenhuma confirmação é fingida:
  // nada de endereço pendente exibido nem de sucesso inventado.
  expect(text).not.toMatch(/E-mail confirmado/i);
  expect(text).not.toMatch(/Acesso confirmado/i);

  await expect(
    page.getByRole("heading", { name: /Vamos localizar sua inscrição/i }),
  ).toBeVisible({ timeout: 30_000 });
  // As duas saídas são <button> no CadastroConfirmacaoPage
  // (conferido na fonte), não links.
  await expect(
    page.getByRole("button", { name: /Voltar para criar conta/i }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("button", { name: /Já confirmei — entrar/i }),
  ).toBeVisible({ timeout: 30_000 });

  await expect.poll(() => readRobots(page), { timeout: 30_000 }).toBe(
    "noindex, nofollow",
  );
  await expect
    .poll(() => hasMainLandmark(page, "main#main-content"), {
      timeout: 30_000,
    })
    .toBe(true);
  const mainCount = await page.evaluate(
    () => document.querySelectorAll("main").length,
  );
  expect(mainCount).toBe(1);
}

test.describe("first access redirect (no pending signup)", () => {
  test.setTimeout(300_000);

  test("/cadastro/primeiro-acesso without a pending signup redirects to the honest confirmation state", async ({
    page,
  }) => {
    await expectFirstAccessRedirect(page);
  });

  test("/cadastro/primeiro-acesso at 360px redirects to the same state without overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await expectFirstAccessRedirect(page);
    await expectNoHorizontalOverflow(page, 360);
  });
});
