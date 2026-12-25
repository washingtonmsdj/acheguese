import { expect, test, type Page } from "@playwright/test";
import {
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// /:state com o banco respondido por fixture (interceptação do Playwright em
// /rest/v1/locations):
// 1. /ba ativa mostra a landing com as cidades;
// 2. /zz e estado inativo são "não encontrado", nunca uma landing inventada.

const STATE_ID = "11111111-1111-4111-8111-111111111111";
const CITY_ID = "22222222-2222-4222-8222-222222222222";

function stateRow(status: string) {
  return {
    id: STATE_ID,
    name: "Bahia",
    full_name: "Bahia",
    slug: "ba",
    type: "state",
    geographic_path: "/br/ba",
    parent_id: null,
    metadata: {},
    status,
  };
}

const cityRow = {
  id: CITY_ID,
  name: "Salvador",
  full_name: "Salvador",
  slug: "salvador",
  type: "city",
  geographic_path: "/br/ba/salvador",
  parent_id: STATE_ID,
  metadata: {},
  status: "active",
};

async function installLocationsFixture(
  page: Page,
  options: { stateStatus?: string } = {},
) {
  const { stateStatus = "active" } = options;
  await page.route("**/rest/v1/locations**", async (route) => {
    const url = new URL(route.request().url());
    const geo = url.searchParams.get("geographic_path");
    const type = url.searchParams.get("type");

    if (geo === "eq./br/ba") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(stateRow(stateStatus)),
      });
    }
    if (geo) {
      // maybeSingle sem linhas: o PostgREST responde 406 com
      // PGRST116 e o supabase-js devolve data = null.
      return route.fulfill({
        status: 406,
        contentType: "application/json",
        body: JSON.stringify({
          code: "PGRST116",
          details: "The result contains 0 rows",
          hint: null,
          message: "JSON object requested, multiple (or no) rows returned",
        }),
      });
    }
    if (type?.includes("city")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([cityRow]),
      });
    }
    if (type?.includes("district")) {
      // Contagem por HEAD: o Content-Range só chega à página se exposto (CORS).
      return route.fulfill({
        status: 200,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-expose-headers": "content-range",
          "content-range": "0-3/4",
        },
        body: "",
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    });
  });
}

test.describe("state landing with a PostgREST fixture", () => {
  test.setTimeout(300_000);

  test("/ba resolved by the fixture renders the real landing with its cities", async ({
    page,
  }) => {
    await installLocationsFixture(page);
    await openPublicRoute(page, "/ba", { dismissConsent: true });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/1 cidade no Achegue-se/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/Outras cidades de Bahia entram aos poucos/i);
    // A landing resolvida não carrega nenhum traço do NotFound.
    expect(text).not.toMatch(/Página não encontrada/i);
    expect(text).not.toMatch(/Ainda não há cidade no ar/i);
    expect(page.url()).toContain("/ba");

    await expect(
      page.getByRole("heading", { name: "Bahia" }),
    ).toBeVisible({ timeout: 30_000 });
    // O nome acessível da linha inclui o subtítulo da cidade.
    await expect(
      page.getByRole("link", { name: /Salvador 4 bairros/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() => hasMainLandmark(page, "main"), {
        timeout: 30_000,
      })
      .toBe(true);
  });

  test("/zz answered 0 rows by the fixture still settles on the honest not-found", async ({
    page,
  }) => {
    await installLocationsFixture(page);
    await openPublicRoute(page, "/zz", { dismissConsent: true });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Página não encontrada/i);
    const text = await readBodyText(page);
    // Com backend respondendo, o slug desconhecido continua sem
    // landing: nada de cidades nem do código como título.
    expect(text).not.toMatch(/cidades? no Achegue-se/i);
    expect(page.url()).toContain("/zz");

    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "ZZ" }),
    ).toHaveCount(0);
  });

  test("/ba with an inactive state in the fixture is treated as not found", async ({
    page,
  }) => {
    await installLocationsFixture(page, { stateStatus: "inactive" });
    await openPublicRoute(page, "/ba", { dismissConsent: true });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Página não encontrada/i);
    const text = await readBodyText(page);
    // Estado que existe mas não está ativo não ganha landing.
    expect(text).not.toMatch(/cidades? no Achegue-se/i);
    expect(page.url()).toContain("/ba");

    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Bahia" }),
    ).toHaveCount(0);
  });
});
