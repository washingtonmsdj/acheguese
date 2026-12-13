import { expect, test } from "@playwright/test";

/**
 * Prelaunch landing — spec×ambiente (onda E2E 6).
 *
 * A página de prelaunch só é servida na raiz quando o build é feito com
 * `VITE_PRELAUNCH_LOCKDOWN=true` (`RootRouteEntry` troca
 * `TerritoryEntryPage` por `PreLaunchLandingPage`); o título, o H1 e o
 * formulário de lista de espera abaixo são exatamente os da página
 * (Helmet "Sua comunidade. Novas possibilidades."). No preview padrão
 * (sem a flag), a raiz serve a home territorial com o título estático
 * do `index.html` ("Seu lugar, mais perto.") — foi essa a "divergência
 * de título" que a onda 5 mediu. Sem a flag no ambiente do teste, a
 * suíte se pula com o motivo declarado, no mesmo desenho fail-closed
 * das suítes de comunidade/gastronomia: rodar contra o build errado
 * provaria o ambiente, não o produto.
 *
 * Onda E2E 7: primeiro exercício real com build dedicado
 * `VITE_PRELAUNCH_LOCKDOWN=true` — a suíte rodou integral (nada
 * skipped). Os seletores de "Bairro"/"Perfil" usam `exact: true`:
 * sem ele, `getByLabel("Bairro")` casa também a seção
 * `#participar` (o título dela contém "bairro") e o Playwright
 * recusa por violação de strict mode.
 *
 * O build dedicado também define a chave de teste pública da
 * Cloudflare (`VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA`,
 * "always passes", feita pra teste automatizado) pra o widget
 * renderizar como em produção. Medido nesta onda (rodadas 3–4,
 * captura da falha): o desafio externo da Cloudflare não se
 * completa no Chromium headless desta VM — a caixa do widget
 * renderiza vazia e nenhum token chega, então o botão segue
 * desabilitado mesmo com o formulário válido. Isso é o desenho
 * fail-closed anti-spam do `PreLaunchWaitlist` funcionando (em
 * produção sem chave nenhuma o botão também nasce desabilitado),
 * não defeito: esta suíte trava o portão (formulário válido +
 * botão desabilitado sem token) e o caminho "token → habilita"
 * segue provado na spec unitária `PreLaunchWaitlist.spec.tsx`,
 * com o widget mockado. As esperas de montagem são explícitas de
 * 30s (shell pesado sob contenção, classe das ondas 2–3/6).
 */
const PRELAUNCH_LOCKDOWN = process.env.VITE_PRELAUNCH_LOCKDOWN === "true";

test.describe("prelaunch landing", () => {
  test.skip(
    !PRELAUNCH_LOCKDOWN,
    "Requer build/preview com VITE_PRELAUNCH_LOCKDOWN=true; sem a flag a raiz serve TerritoryEntryPage.",
  );
  test.setTimeout(60_000);

  test("introduces the community and links to the existing waitlist", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(
      "Achegue-se | Sua comunidade. Novas possibilidades.",
      { timeout: 30_000 },
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "A força é daqui.O futuro é de todos.",
      { timeout: 30_000 },
    );
    await page.getByRole("link", { name: "Quero fazer parte" }).first().click();
    await expect(page).toHaveURL(/#participar$/);
    await page.getByLabel("Nome", { exact: true }).fill("Ana E2E");
    await page.getByLabel("Email ou WhatsApp").fill("ana.e2e@example.com");
    await page.getByLabel("Bairro", { exact: true }).selectOption("Santa Cruz");
    await page.getByLabel("Perfil", { exact: true }).selectOption("morador");
    // Portão anti-spam fail-closed: formulário válido, mas sem o
    // token do Turnstile (o desafio externo não se completa neste
    // ambiente — ver cabeçalho) o envio segue desabilitado.
    await expect(
      page.getByRole("button", { name: "Quero ser avisado" }),
    ).toBeDisabled();
    // O <select> guarda o slug do território, não o rótulo visível.
    await expect(page.getByLabel("Bairro", { exact: true })).toHaveValue("santa-cruz");
    await page
      .getByText("Vai chegar a outras cidades?", { exact: true })
      .click();
    await expect(
      page.getByText(/Ainda não há datas de lançamento/),
    ).toBeVisible();
  });

  test("keeps the home and registration readable on mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
      timeout: 30_000,
    });
    const primaryLink = page
      .getByRole("link", { name: "Quero fazer parte" })
      .first();
    const primaryBox = await primaryLink.boundingBox();
    expect(primaryBox).not.toBeNull();
    if (primaryBox)
      expect(primaryBox.y + primaryBox.height).toBeLessThanOrEqual(844);
    await primaryLink.click();
    await expect(
      page.getByRole("form", { name: "Lista de espera" }),
    ).toBeVisible();
    const metrics = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  });
});
