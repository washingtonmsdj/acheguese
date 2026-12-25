import { expect, test } from "@playwright/test";
import {
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// /:state sem backend. Estado de verdade que não pôde ser lido diz que a
// leitura falhou: nunca vira 404 nem lista de cidades vazia. Sigla que não
// existe é 404 na hora, sem consultar o banco.
test.describe("state landing public route", () => {
  test.setTimeout(300_000);

  test("/ba without a backend says the read failed, never a degraded landing", async ({
    page,
  }) => {
    await openPublicRoute(page, "/ba", { dismissConsent: true });

    await expect(
      page.getByRole("heading", {
        name: "Não foi possível carregar este estado",
      }),
    ).toBeVisible({ timeout: 120_000 });
    const text = await readBodyText(page);
    expect(text).not.toMatch(/Página não encontrada/i);
    expect(text).not.toMatch(/cidades? no Achegue-se/i);
    expect(page.url()).toContain("/ba");
    await expect(
      page.getByRole("button", { name: "Tentar novamente" }),
    ).toBeVisible();
    expect(await hasMainLandmark(page, "main")).toBe(true);
  });

  test("/zz (unknown state) settles on the honest not-found", async ({
    page,
  }) => {
    await openPublicRoute(page, "/zz", { dismissConsent: true });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Página não encontrada/i);
    const text = await readBodyText(page);
    expect(text).toMatch(
      /O endereço que você tentou abrir não existe ou foi movido/i,
    );
    // Slug desconhecido nunca vira landing com o código como
    // título nem lista de cidades inventada.
    expect(text).not.toMatch(/cidades? no Achegue-se/i);
    expect(text).not.toMatch(/Estado não encontrado/i);
    expect(page.url()).toContain("/zz");

    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "ZZ" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /Voltar para o início/i }),
    ).toBeVisible({ timeout: 30_000 });
  });
});
