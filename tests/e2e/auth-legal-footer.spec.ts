/**
 * Auth Legal Footer E2E
 *
 * Contrato real do produto (onda E2E 6 — divergência spec×produto
 * resolvida com prova de execução e de código):
 *
 * - A skip-link `a[href="#main-content"]` existe nas 3 telas públicas de
 *   auth, porque todas usam `AuthBrandHeader` (que a renderiza) sobre um
 *   `<main id="main-content">`. A onda 5 chegou a registrar "cadastro sem
 *   skip-link", mas a re-execução dirigida provou o contrário: a asserção
 *   da skip-link passa nas 3 rotas; quem falhava era só o rodapé.
 * - O rodapé legal (`AuthFooter`) é, por desenho deliberado do concept
 *   (comentário no próprio componente), visível **só na tela de entrada
 *   (login) e só no mobile** (`lg:hidden`): nas demais rotas o componente
 *   devolve `null` e no desktop ele fica oculto. Os rótulos reais dos
 *   links são "Termos", "Privacidade" e "Ajuda" — a spec antiga exigia
 *   "Termos de uso"/"Política de privacidade"/"Suporte" em todas as
 *   rotas no viewport desktop, um contrato que o produto nunca teve.
 *
 * Esta spec trava o contrato que existe. Ampliar o rodapé para as demais
 * rotas/desktop é decisão de produto/design (muda os baselines visuais
 * do concept), não conserto de defeito.
 */
import { expect, test } from "@playwright/test";

const AUTH_ROUTES = [
  { path: "/login", label: "Login" },
  { path: "/cadastro", label: "Cadastro" },
  { path: "/reset-password?expired=1", label: "Reset Password" },
];

const MOUNT_TIMEOUT = 30_000;

for (const route of AUTH_ROUTES) {
  test(`${route.label} exibe o atalho para o conteúdo`, async ({ page }) => {
    await page.goto(route.path, { waitUntil: "domcontentloaded" });

    // Skip-link a11y (fica sr-only até receber foco). A espera explícita
    // cobre a montagem do shell pesado sob contenção (classe das ondas
    // E2E 2–3: espera estourada não é defeito de produto).
    const skipLink = page.getByRole("button", {
      name: "Pular para o conteúdo principal",
    });
    await expect(skipLink).toHaveCount(1, { timeout: MOUNT_TIMEOUT });
    await expect(page.locator("#main-content")).toHaveCount(1, {
      timeout: MOUNT_TIMEOUT,
    });
  });
}

test("Login no mobile exibe o rodapé legal com os links reais", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login", { waitUntil: "domcontentloaded" });

  const footer = page.locator("footer");
  await expect(footer).toBeVisible({ timeout: MOUNT_TIMEOUT });
  await expect(
    footer.getByRole("link", { name: /^Termos$/ }),
  ).toBeVisible();
  await expect(
    footer.getByRole("link", { name: /^Privacidade$/ }),
  ).toBeVisible();
  await expect(footer.getByRole("link", { name: /^Ajuda$/ })).toBeVisible();
});

test("Login no desktop mantém o rodapé legal oculto (desenho lg:hidden)", async ({
  page,
}) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });

  const footer = page.locator("footer");
  await expect(footer).toHaveCount(1, { timeout: MOUNT_TIMEOUT });
  await expect(footer).toBeHidden();
});

for (const route of AUTH_ROUTES.filter((route) => route.path !== "/login")) {
  test(`${route.label} não renderiza rodapé legal (desenho só-login)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route.path, { waitUntil: "domcontentloaded" });

    // Espera a tela montar (skip-link presente) antes de julgar a ausência.
    await expect(
      page.getByRole("button", { name: "Pular para o conteúdo principal" }),
    ).toHaveCount(1, { timeout: MOUNT_TIMEOUT });
    await expect(page.locator("footer")).toHaveCount(0);
  });
}
