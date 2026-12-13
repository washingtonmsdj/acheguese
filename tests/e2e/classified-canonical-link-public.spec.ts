import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_MOBILE_VIEWPORT,
  expectNoHorizontalOverflow,
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 21: superfície nova — a URL canônica de classificado
// /:uf/:cidade/:bairro/classificados/:categoria/:subcategoria/:slug/:publicId,
// irmã do link curto /c/:publicId da onda 20. Nenhuma spec da lane
// visitava essa rota.
//
// O que a fonte promete e o que o runtime entrega são coisas
// diferentes, e esta spec trava o que o runtime entrega hoje:
//
// - `ClassifiedUrlService` declara a canônica como o padrão
//   oficial de URL pública do classificado e o componente
//   `ClassifiedCanonicalRoute` (src/app/routes/classifieds/)
//   sabe resolver pelo public_id via `resolveByCanonicalUrl`,
//   renderizando o detalhe ou o 404 próprio ("Classificado não
//   encontrado" + "Voltar para classificados").
// - MAS nenhuma árvore de rotas registra a canônica (varredura
//   de src/app/routes e src/core/routing: o componente não é
//   importado por nenhuma rota — o mesmo órfão da onda 20). No
//   runtime, a URL de 8 segmentos nem casa com a rota
//   territorial: cai direto no NotFound genérico do app, sem
//   consultar locations nem classifieds.
//
// Provas da sonda (e2e-onda21-run1-sonda.log, Chromium real
// contra o preview do dist em cache):
// 1. Sem backend: a canônica assenta no NotFound genérico
//    ("ERRO 404" + "Página não encontrada"), URL mantida, um
//    único <main> sem id (nem a casca territorial monta), e
//    ZERO requisições a /rest/v1/classifieds e a locations —
//    o resolvedor de classificados nunca roda.
// 2. Com fixture de PostgREST servindo a linha do classificado
//    com public_id=abc12345: o MESMO 404 genérico — nem o
//    título do classificado aparece. Não é falta de dado; é
//    falta de fiação da rota, como no link curto.
// 3. O 404 exibido NÃO é o da rota canônica: "Classificado não
//    encontrado" e "Voltar para classificados" não aparecem.
//
// Esta spec NÃO conserta a fiação (ligar a rota é decisão da
// frente dona de classificados/integração — o módulo está
// pausado fail-closed); ela trava o comportamento atual pra que
// a integração veja a regressão/o conserto no dia em que a rota
// for ligada: nesse dia estes testes devem ser reescritos pro
// contrato resolvido, não afrouxados. Mesmo padrão das ondas
// 12 e 20.

const CANONICAL_PATH =
  "/ba/salvador/complexo-do-nordeste-de-amaralina/classificados/veiculos/bicicletas/bicicleta-usada/abc12345";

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
  // O 404 próprio da rota canônica nunca aparece: a rota não roda.
  expect(text).not.toMatch(/Classificado não encontrado/i);
  expect(text).not.toMatch(/Voltar para classificados/i);
  expect(page.url()).toContain(CANONICAL_PATH);
  await expect(
    page.getByRole("heading", { name: "Página não encontrada" }),
  ).toBeVisible({ timeout: 30_000 });
}

test.describe("classified canonical link /:uf/:cidade/:bairro/classificados/.../:publicId", () => {
  test.setTimeout(300_000);

  test("canonical URL without backend settles on the generic not-found and never queries classifieds", async ({
    page,
  }) => {
    const classifiedsRequests = watchClassifiedsRequests(page);
    await openPublicRoute(page, CANONICAL_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    // O resolvedor nunca roda: nenhuma leitura da tabela de
    // classificados parte da página.
    expect(classifiedsRequests).toEqual([]);
    // A casca territorial nem monta: há um <main>, mas não é o
    // main#main-content do shell (divergência de landmark
    // registrada, provada sem fingir o contrato do shell).
    await expect
      .poll(() => hasMainLandmark(page, "main"), { timeout: 30_000 })
      .toBe(true);
    expect(await hasMainLandmark(page, "main#main-content")).toBe(false);
  });

  test("canonical URL with the classified served by a fixture still settles on the generic not-found", async ({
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
            territory: {
              geographic_path: "/br/ba/salvador/complexo-do-nordeste-de-amaralina",
            },
          },
        ]),
      });
    });
    await openPublicRoute(page, CANONICAL_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    const text = await readBodyText(page);
    // Com o classificado existente no backend, o detalhe continua
    // inalcançável pela URL canônica.
    expect(text).not.toMatch(/Bicicleta usada/i);
    expect(classifiedsRequests).toEqual([]);
  });

  test("canonical URL on a 360px viewport settles on the same honest not-found without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize(DEFAULT_MOBILE_VIEWPORT);
    await openPublicRoute(page, CANONICAL_PATH, { dismissConsent: true });

    await expectGenericNotFound(page);
    await expectNoHorizontalOverflow(page);
  });
});
