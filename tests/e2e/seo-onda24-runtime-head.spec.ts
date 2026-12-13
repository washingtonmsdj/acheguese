import { expect, test } from "@playwright/test";

// Onda 24: prova de RUNTIME (preview servido + Chromium real) de que as
// seis paginas publicas corrigidas na onda 23 emitem titulo e canonical
// PROPRIOS no <head> renderizado — nao o fallback da raiz
// ("Achegue-se - Comunidade hiperlocal", sem canonical desde a onda 7).
// As travas das ondas 2-23 sao estaticas (leem o fonte); esta spec confere
// o que o navegador realmente recebe/monta contra o preview.

import { expectOwnHead } from "./seo-runtime-head-helper";

test.describe("SEO onda 24 — head proprio em runtime (preview)", () => {
  test.setTimeout(300_000);

  test("landing de estado /ba emite titulo do estado e canonical /ba", async ({ page }) => {
    // A landing le o estado do PostgREST (locations, geographic_path
    // /br/ba). Sem backend de E2E disponivel nesta VM, a consulta e
    // respondida por fixture DECLARADA (padrao da comunidade onda 3):
    // o componente, a emissao do SEO e o head sao 100% codigo real do
    // produto; so o dado do estado e o da fixture. Sem o mock, a pagina
    // cai no nao-encontrado honesto (provado na rodada 2 desta onda).
    await page.route("**/rest/v1/locations*", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("geographic_path")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "fixture-state-ba",
            name: "Bahia",
            full_name: "Bahia",
            slug: "ba",
            type: "state",
            geographic_path: "/br/ba",
            metadata: {},
            status: "active",
          }),
        });
        return;
      }
      if (request.method() === "HEAD") {
        await route.fulfill({
          status: 200,
          headers: { "content-range": "*/0" },
          body: "",
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    });
    await expectOwnHead(page, "/ba", "Bahia | Achegue-se", "/ba");
  });

  test("landing do pais /br emite titulo Brasil e canonical /br", async ({ page }) => {
    await expectOwnHead(page, "/br", /^Brasil \| Achegue-se$/, "/br");
  });

  test("BuscaPage /busca emite titulo Busca e canonical /busca", async ({ page }) => {
    await expectOwnHead(page, "/busca", "Busca | Achegue-se", "/busca");
  });

  test("BuscarPage emite canonical do caminho real, sem a query", async ({ page }) => {
    await expectOwnHead(
      page,
      "/buscar?q=acaraje",
      "Procurar no bairro | Achegue-se",
      "/buscar",
    );
  });

  test("MapaPage /mapa emite titulo Mapa e canonical /mapa", async ({ page }) => {
    await expectOwnHead(page, "/mapa", "Mapa | Achegue-se", "/mapa");
  });

  test("NearbyPage /perto-de-mim emite titulo e canonical proprios", async ({ page }) => {
    await expectOwnHead(
      page,
      "/perto-de-mim",
      "Perto de mim | Achegue-se",
      "/perto-de-mim",
    );
  });

  test("controle: o shell cru do preview nao traz canonical (head nasce no runtime)", async ({
    request,
  }) => {
    const response = await request.get("/");
    const html = await response.text();
    // O index.html servido e so a casca do SPA: quem emite titulo/canonical
    // proprios e o Helmet de cada pagina em runtime — por isso a prova
    // acima e feita no DOM renderizado, nao neste HTML.
    expect(html).not.toContain('rel="canonical"');
  });
});
