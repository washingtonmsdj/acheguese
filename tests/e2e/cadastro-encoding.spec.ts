import { expect, test } from "@playwright/test";

const UNIQUE = Date.now();
const EMAIL = `e2e-encoding-${UNIQUE}@example.com`;
const PASSWORD = "SenhaSegura@2026";
const NAME_LABEL = /Nome completo|^Nome$/i;

test.describe("Cadastro — encoding da identidade", () => {
  // O fluxo completo (montagem do shell + 5 campos + submit) não cabe
  // no timeout default de teste de 30s sob contenção; as suítes irmãs
  // de onboarding usam 120s pelo mesmo motivo.
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    // A spec é hermética por desenho: ela prova a jornada de encoding
    // pelo formulário real, não os serviços de rede. Antes do signup,
    // o submit faz a checagem autoritativa de disponibilidade do nome
    // de usuário (PublicIdentityService → GET /rest/v1/profiles com
    // username=eq.); sem backend alcançável essa checagem nunca
    // devolve "available" e o signup nem é chamado. O mock devolve a
    // resposta real de "nenhum perfil com este username" (lista
    // vazia = disponível); o HIBP de senha é fail-open por desenho e
    // não precisa de mock.
    await page.route(/\/rest\/v1\/profiles\?.*username=eq\./, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      }),
    );
    await page.route(/\/auth\/v1\/signup/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: { id: "e2e-user", email: EMAIL },
          session: null,
        }),
      }),
    );
  });

  test("preserva nome com acentos e não exige território no cadastro inicial", async ({ page }) => {
    await page.goto("/cadastro");

    // Âncora de prontidão = primeiro campo do formulário, visível nos
    // dois layouts. O H1 "Comece pelo seu perfil pessoal." só existe no
    // layout mobile (lg:hidden); no desktop o herói é "Comece por você.".
    // A espera explícita cobre o shell pesado sob contenção (a janela
    // default de 5s estourava com a página ainda no loader global).
    await expect(page.getByLabel(NAME_LABEL)).toBeVisible({ timeout: 30_000 });
    await page.getByLabel(NAME_LABEL).fill("Ana Conceição");
    await page.getByLabel(/Nome de usuário/i).fill(`ana_enc_${UNIQUE}`);
    await page.getByLabel(/^E-mail$/i).fill(EMAIL);
    await page.getByLabel(/^Senha$/i).fill(PASSWORD);
    await page.getByLabel(/Aceito os Termos/i).check();

    await expect(page.getByText("Ana Conceição")).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: /Estado|Cidade|Bairro/i })).toHaveCount(0);
    await page.getByRole("button", { name: /Criar minha conta/i }).click();

    await page.waitForURL(/\/cadastro\/confirmacao/, { timeout: 30_000 });
    await expect(page.getByText(EMAIL)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("body")).not.toContainText("ConceiÃ");
  });
});
