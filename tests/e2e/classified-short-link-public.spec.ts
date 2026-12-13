import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_MOBILE_VIEWPORT,
  expectNoHorizontalOverflow,
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 20: superfície nova — o link curto de classificado
// /c/:publicId. Nenhuma spec da lane visitava essa rota.
//
// O que a fonte promete e o que o runtime entrega são coisas
// diferentes, e esta spec trava o que o runtime entrega hoje:
//
// - `ClassifiedUrlService.buildShortUrl` gera /c/<public_id> e o
//   serviço de compartilhamento devolve esse link; o componente
//   `ClassifiedShortRoute` (src/app/routes/classifieds/) sabe
//   resolver o public_id via `resolveByPublicId` e renderizar o
//   detalhe ou o 404 próprio ("Classificado não encontrado").
// - MAS nenhuma árvore de rotas registra /c/:publicId (varredura
//   de src/app/routes e src/core/routing: o componente não é
//   importado por nenhuma rota). No runtime, /c/abc12345 casa
//   com a rota territorial de dois segmentos e a página pede
//   `locations?geographic_path=eq./br/c/abc12345` — o resolvedor
//   de classificados nunca roda.
//
// Provas da sonda (e2e-onda20-run1-sonda.log e run1b, Chromium
// real contra o preview do dist em cache):
// 1. Sem backend: /c/abc12345 assenta no NotFound genérico do app
//    ("ERRO 404" + "Página não encontrada"), URL mantida, e ZERO
//    requisições a /rest/v1/classifieds — só locations.
// 2. Com fixture de PostgREST servindo a linha do classificado
//    com public_id=abc12345: o MESMO 404 genérico — nem o título
//    do classificado aparece, porque a rota nunca resolve. Não é
//    falta de dado; é falta de fiação da rota.
// 3. O 404 exibido NÃO é o da rota curta: "Classificado não
//    encontrado" e "Voltar para classificados" não aparecem.
//
// Esta spec NÃO conserta a fiação (ligar a rota é decisão da
// frente dona de classificados/integração — o módulo está
// pausado fail-closed); ela trava o comportamento atual pra que
// a integração veja a regressão/o conserto no dia em que a rota
// for ligada: nesse dia estes testes devem ser reescritos pro
// contrato resolvido, não afrouxados.

const SHORT_PATH = "/c/abc12345";

function watchClassifiedsRequests(page: Page) {
  const classifiedsRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/rest/v1/classifieds")) {
      classifiedsRequests.push(req.url());
    }
  });
  return classifiedsRequests;
}

async function expectGenericNotFound(page: Page) {
  await expect
    .poll(async () => readBodyText(page), { timeout: 120_000 })
    .toMatch(/Página não encontrada/i);
  const text = await readBodyText(page);
  expect(text).toMatch(/ERRO 404/i);
  // O 404 próprio da rota curta nunca aparece: a rota não roda.
  expect(text).not.toMatch(/Classificado não encontrado/i);
  expect(text).not.toMatch(/Voltar para classificados/i);
  expect(page.url()).toContain(SHORT_PATH);
  await expect(
    page.getByRole("heading", { name: "Página não encontrada" }),
  ).toBeVisible({ timeout: 30_000 });
}

test.describe("classified short link /c/:publicId", () => {
  test.setTimeout(300_000);

  test("/c/:publicId without backend settles on the generic not-found and never queries classifieds", async ({
    page,
  }) => {
    const classifiedsRequests = watchClassifiedsRequests(page);
    await openPublicRoute(page, SHORT_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    // O resolvedor nunca roda: nenhuma leitura da tabela de
    // classificados parte da página.
    expect(classifiedsRequests).toEqual([]);
    await expect
      .poll(() => hasMainLandmark(page, "main#main-content"), {
        timeout: 30_000,
      })
      .toBe(true);
  });

  test("/c/:publicId with the classified served by a fixture still settles on the generic not-found", async ({
    page,
  }) => {
    const classifiedsRequests = watchClassifiedsRequests(page);
    await page.route("**/rest/v1/classifieds**", async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "33333333-3333-4333-8333-333333333333",
            public_id: "abc12345",
            slug: "bicicleta-usada",
            title: "Bicicleta usada",
            status: "active",
            category_slug: "veiculos",
            subcategory_slug: "bicicletas",
            territory: { geographic_path: "/br/ba/salvador" },
          },
        ]),
      });
    });
    await openPublicRoute(page, SHORT_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    const text = await readBodyText(page);
    // Com o classificado existente no backend, o detalhe continua
    // inalcançável pelo link curto.
    expect(text).not.toMatch(/Bicicleta usada/i);
    expect(classifiedsRequests).toEqual([]);
  });

  test("/c/:publicId on a 360px viewport settles on the same honest not-found without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize(DEFAULT_MOBILE_VIEWPORT);
    await openPublicRoute(page, SHORT_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    await expectNoHorizontalOverflow(page);
  });
});
