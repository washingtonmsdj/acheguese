import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_MOBILE_VIEWPORT,
  expectNoHorizontalOverflow,
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 22: superfície nova — a URL premium curta de empresa
// /p/:slug, irmã dos links de classificado das ondas 20/21.
// Nenhuma spec da lane visitava essa rota.
//
// O que a fonte promete e o que o runtime entrega são coisas
// diferentes, e esta spec trava o que o runtime entrega hoje:
//
// - `BusinessUrlService.buildUrls` gera `premium: /p/<slug>`
//   pra toda empresa premium, `useBusinessNavigation` navega
//   pra ela, `BusinessSlugSection` exibe a URL absoluta
//   /p/<slug> pra empresa como o link dela e o
//   `PremiumBusinessSiteRoute` sabe resolver o slug via
//   `PremiumBusinessSiteResolver` (business_premium_links →
//   public_business_search), com loader próprio "Abrindo link
//   premium..." e redirect pra /404 quando não resolve.
// - MAS a árvore de rotas do MVP NÃO registra /p/:slug — há
//   até uma trava unitária (premiumBusinessSite.spec.ts) que
//   exige a ausência: "preserves the premium implementation
//   without exposing it in the MVP route tree". A contradição
//   registrada: o link premium é gerado e exibido ao dono da
//   empresa, mas a rota é deliberadamente não exposta.
// - No runtime, /p/<slug> tem 2 segmentos e casa com a rota
//   territorial de estado/cidade: a página pede locations com
//   geographic_path=/br/p/<slug> (estado "p", cidade "<slug>")
//   — o resolvedor premium nunca é montado.
//
// Provas da sonda (e2e-onda22-run1-sonda.log, Chromium real
// contra o preview do dist em cache):
// 1. Sem backend: /p/tonecos-studios assenta no NotFound
//    genérico ("ERRO 404" + "Página não encontrada"), URL
//    mantida, dois <main> (casca com main#main-content + o da
//    página, divergência conhecida das ondas 13/14/20), e ZERO
//    requisições a /rest/v1/business_premium_links e a
//    /rest/v1/public_business_search — só locations.
// 2. Com fixture de PostgREST servindo a empresa premium nas
//    duas tabelas do resolvedor: o MESMO 404 genérico e ZERO
//    requisições a elas — o nome da empresa não aparece. Não é
//    falta de dado; é a rota fora da árvore, como nas ondas
//    20/21.
// 3. O loader/redirect próprios da rota premium nunca
//    aparecem: "Abrindo link premium" ausente nos dois mundos.
//
// Esta spec NÃO conserta a fiação nem questiona a trava
// unitária: expor ou não /p/:slug no MVP é decisão do
// dono/integração (e, se um dia a rota for ligada, a trava
// unitária e estes testes devem ser reescritos pro contrato
// resolvido, não afrouxados). Mesmo padrão das ondas 12/20/21.

const PREMIUM_PATH = "/p/tonecos-studios";

function watchPremiumResolverRequests(page: Page) {
  const resolverRequests: string[] = [];
  page.on("request", (req) => {
    if (
      req.url().includes("/rest/v1/business_premium_links") ||
      req.url().includes("/rest/v1/public_business_search")
    ) {
      resolverRequests.push(req.url());
    }
  });
  return resolverRequests;
}

async function expectGenericNotFound(page: Page) {
  await expect
    .poll(async () => readBodyText(page), { timeout: 120_000 })
    .toMatch(/Página não encontrada/i);
  const text = await readBodyText(page);
  expect(text).toMatch(/ERRO 404/i);
  // O loader da rota premium nunca aparece: a rota não roda.
  expect(text).not.toMatch(/Abrindo link premium/i);
  expect(page.url()).toContain(PREMIUM_PATH);
  await expect(
    page.getByRole("heading", { name: "Página não encontrada" }),
  ).toBeVisible({ timeout: 30_000 });
}

test.describe("business premium short link /p/:slug", () => {
  test.setTimeout(300_000);

  test("premium URL without backend settles on the generic not-found and never queries the premium resolver", async ({
    page,
  }) => {
    const resolverRequests = watchPremiumResolverRequests(page);
    await openPublicRoute(page, PREMIUM_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    // O resolvedor nunca roda: nenhuma leitura das tabelas do
    // PremiumBusinessSiteResolver parte da página.
    expect(resolverRequests).toEqual([]);
    // A casca territorial monta (a URL casa com a rota de
    // estado/cidade): o main#main-content do shell está presente.
    await expect
      .poll(() => hasMainLandmark(page, "main#main-content"), {
        timeout: 30_000,
      })
      .toBe(true);
  });

  test("premium URL with the premium business served by a fixture still settles on the generic not-found", async ({
    page,
  }) => {
    const resolverRequests = watchPremiumResolverRequests(page);
    await page.route("**/rest/v1/business_premium_links**", async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            profile_id: "11111111-1111-4111-8111-111111111111",
            slug: "tonecos-studios",
            premium_slug: "tonecos-studios",
            is_premium: true,
            geographic_path:
              "/br/ba/salvador/complexo-do-nordeste-de-amaralina",
          },
        ]),
      });
    });
    await page.route("**/rest/v1/public_business_search**", async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "11111111-1111-4111-8111-111111111111",
            profile_id: "11111111-1111-4111-8111-111111111111",
            slug: "tonecos-studios",
            name: "Tonecos Studios",
            is_premium: true,
            geographic_path:
              "/br/ba/salvador/complexo-do-nordeste-de-amaralina",
          },
        ]),
      });
    });
    await openPublicRoute(page, PREMIUM_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    const text = await readBodyText(page);
    // Com a empresa premium existente no backend, o site
    // premium continua inalcançável pela URL /p/:slug.
    expect(text).not.toMatch(/Tonecos Studios/i);
    expect(resolverRequests).toEqual([]);
  });

  test("premium URL on a 360px viewport settles on the same honest not-found without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize(DEFAULT_MOBILE_VIEWPORT);
    await openPublicRoute(page, PREMIUM_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    await expectNoHorizontalOverflow(page);
  });
});
