/**
 * E2E — /login PasswordInput
 *
 * Contrato real do produto (onda E2E 6 — divergência spec×produto
 * resolvida com prova): no concept de auth, o medidor de força é
 * opt-in do `PasswordInput` (`showStrength`) e **nenhuma tela o liga**:
 * o LoginPage nem passa a prop, e o CadastroPage passa
 * `showStrength={false}` explicitamente, usando texto de dica no lugar.
 * A spec antiga exigia a barra com "Fraca"/"Forte" ao digitar — um
 * recurso que o produto desligou por desenho (a spec unitária do
 * componente trava que o medidor só renderiza quando ligado).
 *
 * Valida então que o campo de senha na página de login:
 *  - Não exibe a checklist de requisitos.
 *  - Não exibe medidor/rótulo de força ao digitar (desenho atual).
 *  - Permite alternar visibilidade (mostrar/ocultar) via botão toggle.
 *
 * Se o produto decidir ligar o medidor no login, o caminho é
 * `showStrength` + `strengthValue={password}` + `showRequirements={false}`
 * no LoginPage — e esta spec volta a exigir "Fraca"/"Forte".
 */

import { expect, test, type Page } from "@playwright/test";

const PASSWORD_STRONG = "SenhaSegura@2026";

async function gotoLogin(page: Page) {
  await page.goto("/login");
  await page.locator("#login-password").waitFor({ state: "visible", timeout: 30_000 });
}

test.describe("/login — PasswordInput", () => {
  test("não renderiza checklist de requisitos ao digitar", async ({ page }) => {
    await gotoLogin(page);
    const passwordInput = page.locator("#login-password");

    // Sem valor digitado → nem barra nem checklist devem aparecer.
    await expect(passwordInput).toHaveAttribute("type", "password");
    await expect(page.getByText(/Mínimo de \d+ caracteres/i)).toHaveCount(0);
    await expect(page.getByText(/Pelo menos uma letra maiúscula/i)).toHaveCount(0);

    // Ao digitar, a barra aparece — mas os itens da checklist NUNCA devem aparecer.
    await passwordInput.fill("abc");
    await expect(page.getByText(/Pelo menos uma letra maiúscula/i)).toHaveCount(0);
    await expect(page.getByText(/Pelo menos um número/i)).toHaveCount(0);
    await expect(page.getByText(/Pelo menos um caractere especial/i)).toHaveCount(0);
    await expect(page.getByText(/Mínimo de \d+ caracteres/i)).toHaveCount(0);

    // <ul> de requisitos não deve existir dentro do wrapper do PasswordInput.
    const passwordWrapper = passwordInput.locator("xpath=ancestor::div[contains(@class,'space-y-2')][1]");
    await expect(passwordWrapper.locator("ul li")).toHaveCount(0);
  });

  test("não exibe medidor nem rótulo de força ao digitar (desenho do concept)", async ({ page }) => {
    await gotoLogin(page);
    const passwordInput = page.locator("#login-password");
    const wrapper = passwordInput.locator(
      "xpath=ancestor::div[contains(@class,'space-y-2')][1]",
    );

    // Nem senha fraca nem forte fazem aparecer rótulo de força:
    // o medidor é opt-in e o login não o liga (ver cabeçalho).
    await passwordInput.fill("abc");
    await expect(wrapper.getByText(/Fraca|Razoável|Boa|Forte/i)).toHaveCount(0);

    await passwordInput.fill(PASSWORD_STRONG);
    await expect(wrapper.getByText(/Fraca|Razoável|Boa|Forte/i)).toHaveCount(0);
    await expect(wrapper.locator("ul li")).toHaveCount(0);
  });

  test("botão de mostrar/ocultar alterna o tipo do input", async ({ page }) => {
    await gotoLogin(page);
    const passwordInput = page.locator("#login-password");
    await passwordInput.fill(PASSWORD_STRONG);
    await expect(passwordInput).toHaveAttribute("type", "password");

    await page.getByRole("button", { name: /mostrar senha/i }).click();
    await expect(passwordInput).toHaveAttribute("type", "text");

    await page.getByRole("button", { name: /ocultar senha/i }).click();
    await expect(passwordInput).toHaveAttribute("type", "password");
  });
});
