import { expect, test, type Page } from "@playwright/test";
import {
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 18: superfície nova — a landing de estado /:state
// RESOLVIDA, com backend simulado por fixture de PostgREST
// (interceptação de rota do Playwright sobre /rest/v1/locations).
// As ondas 16/17 provaram /ba e /zz SEM backend: as duas caem no
// NotFound honesto. Faltava o complemento — com a consulta
// respondida, a landing de verdade aparece:
//
// - getStateData('br', slug): linha de `locations` com
//   geographic_path=/br/<slug>, type=state (maybeSingle);
// - getActiveCitiesByState(stateId): cidades type=city,
//   status=active, parent_id=stateId, filtradas por
//   isTerritoryVisibleInLanding (metadata vazia = visível);
// - por cidade, contagem de bairros via HEAD count=exact.
//
// A fixture responde exatamente esse contrato (sonda da onda,
// logs e2e-onda18-run1*-sonda.log, Chromium real contra o preview
// do dist em cache):
//
// 1. /ba resolvida: H1 "Bahia", "1 cidade disponível", seção
//    "Cidades ativas" com o botão "Salvador" e a nota "Em breve
//    em mais cidades de Bahia" — e NENHUM traço do NotFound.
// 2. /zz com backend: o PostgREST responde 406/PGRST116 (0 linhas
//    pro maybeSingle) e a página cai no MESMO NotFound honesto
//    das ondas 16/17 — a fixture discrimina; estado desconhecido
//    não vira landing só porque agora há backend.
// 3. /ba com o estado INATIVO na fixture (status != 'active'):
//    a página trata como não-encontrado (guarda explícita do
//    StateLandingPage) — estado que existe mas não está ativo
//    não ganha landing pública.
//
// Limitação declarada da fixture: a contagem de bairros viaja no
// header Content-Range da resposta HEAD, e o route.fulfill do
// Playwright NÃO entrega esse header à página (provado na sonda:
// fetch HEAD na página lê content-range = null). Sem o header, o
// supabase-js devolve count nulo e o district_count assenta em 0
// — por isso o cartão da cidade mostra "Cidade inteira" nesta
// fixture. É artefato do transporte da fixture, não contrato do
// produto: a spec trava o cartão por nome da cidade e NÃO trava
// o texto de bairros em nenhum dos dois sentidos.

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
    if (type === "eq.city") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([cityRow]),
      });
    }
    if (type === "eq.district") {
      // Contagem HEAD: o Content-Range não atravessa o fulfill
      // (limitação declarada no cabeçalho); responde 200 vazio.
      return route.fulfill({ status: 200, body: "" });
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
      .toMatch(/Cidades ativas/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/1 cidade disponível/i);
    expect(text).toMatch(/Em breve em mais cidades de Bahia/i);
    // A landing resolvida não carrega nenhum traço do NotFound.
    expect(text).not.toMatch(/Página não encontrada/i);
    expect(text).not.toMatch(/ERRO 404/i);
    expect(text).not.toMatch(/Nenhuma cidade disponível/i);
    expect(page.url()).toContain("/ba");

    await expect(
      page.getByRole("heading", { name: "Bahia" }),
    ).toBeVisible({ timeout: 30_000 });
    // O nome acessível do cartão inclui o subtítulo da cidade
    // (o seletor "Cidade: salvador" da casca também casaria
    // /Salvador/ sozinho — violação de strict mode medida).
    await expect(
      page.getByRole("button", { name: /Salvador Cidade inteira/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() => hasMainLandmark(page, "main#main-content"), {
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
    expect(text).toMatch(/ERRO 404/i);
    // Com backend respondendo, o slug desconhecido continua sem
    // landing: nada de cidades nem do código como título.
    expect(text).not.toMatch(/Cidades ativas/i);
    expect(text).not.toMatch(/cidade disponível/i);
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
    expect(text).toMatch(/ERRO 404/i);
    // Estado que existe mas não está ativo não ganha landing.
    expect(text).not.toMatch(/Cidades ativas/i);
    expect(text).not.toMatch(/cidade disponível/i);
    expect(page.url()).toContain("/ba");

    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Bahia" }),
    ).toHaveCount(0);
  });
});
