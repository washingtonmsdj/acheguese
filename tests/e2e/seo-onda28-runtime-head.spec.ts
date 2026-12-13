import { test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { expectOwnHead } from "./seo-runtime-head-helper";

// Onda 28: prova de RUNTIME (preview servido + Chromium real) da view de
// BUSCA dentro do territorio — a ultima superficie do portal sem prova
// de runtime. Mapa e perto-de-mim foram provados na onda 27; a busca
// passa pelo mesmo TerritorialLayout/TerritorialSEO e a experiencia
// (BuscaPage) ja tinha o contrato `embedded`, mas a superficie nunca
// tinha sido exercitada no navegador: se o <SEO> standalone da BuscaPage
// vazasse (chunk lazy monta por ultimo, a classe dos defeitos das ondas
// 24-27), a pagina territorial declararia canonical /busca.
//
// A rota /ba/salvador/complexo-do-nordeste-de-amaralina/busca e servida
// pela rota de modulo territorial (TerritorialSearchPortalPage) e pelo
// ramo :portalView do portal — as duas caem na mesma URL e na mesma
// view "search" do TerritoryPortalPage sob o TerritorialLayout.
//
// Diferenca pra onda 27: o slug busca NAO esta em moduleKeysBySlug do
// layout (so mapa e perto-de-mim estao), entao a disponibilidade do
// grupo NAO consulta module_rollouts pra esta view — a fixture e so a
// resolucao territorial, no mesmo padrao declarado da onda 26. O titulo
// esperado e o do SSOT buildTerritorialMetadata pro grupo com modulo:
//   "Achegue-se <Grupo> | <Rotulo> em <Cidade>"
// com o rotulo 'Busca' do MODULE_COPY.
//
// Superficies e heads esperados:
//   /ba/salvador/complexo-do-nordeste-de-amaralina/busca
//     -> "Achegue-se Complexo do Nordeste de Amaralina | Busca em Salvador"
//   .../busca?q=acaraje (a navegacao do portal anexa ?q=)
//     -> o MESMO head: o canonical territorial nao carrega a query.

const FIXTURE_TS = "2026-01-01T00:00:00.000Z";
const CITY_ID = "fixture-city-salvador";
const GROUP_ID = "fixture-group-complexo";
const GROUP_PATH = "/ba/salvador/complexo-do-nordeste-de-amaralina";
const SEARCH_PATH = `${GROUP_PATH}/busca`;
const EXPECTED_TITLE =
  "Achegue-se Complexo do Nordeste de Amaralina | Busca em Salvador";

type LocationRow = Record<string, unknown>;

function locationRow(partial: LocationRow): LocationRow {
  return {
    parent_id: null,
    status: "active",
    metadata: {},
    created_at: FIXTURE_TS,
    updated_at: FIXTURE_TS,
    ...partial,
  };
}

const CITY_ROW = locationRow({
  id: CITY_ID,
  parent_id: "fixture-state-ba",
  type: "city",
  slug: "salvador",
  name: "Salvador",
  full_name: "Salvador, BA",
  geographic_path: "/br/ba/salvador",
});

const MEMBER_ROWS: LocationRow[] = [
  ["nordeste-de-amaralina", "Nordeste de Amaralina"],
  ["santa-cruz", "Santa Cruz"],
  ["vale-das-pedrinhas", "Vale das Pedrinhas"],
  ["chapada-do-rio-vermelho", "Chapada do Rio Vermelho"],
].map(([slug, name]) =>
  locationRow({
    id: `fixture-loc-${slug}`,
    parent_id: CITY_ID,
    type: "district",
    slug,
    name,
    full_name: `${name}, Salvador - BA`,
    geographic_path: `/br/ba/salvador/${slug}`,
  }),
);

const GROUP_ROW = {
  id: GROUP_ID,
  slug: "complexo-do-nordeste-de-amaralina",
  name: "Complexo do Nordeste de Amaralina",
  description: "Fixture declarada da prova de runtime da onda 28.",
  anchor_city_id: CITY_ID,
  status: "active",
  metadata: {},
  created_at: FIXTURE_TS,
  updated_at: FIXTURE_TS,
};

async function fulfillJson(route: Route, body: unknown) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

async function fulfillHead(route: Route) {
  await route.fulfill({
    status: 200,
    headers: { "content-range": "*/0" },
    body: "",
  });
}

function eqFilter(url: URL, key: string): string | null {
  const raw = url.searchParams.get(key);
  return raw && raw.startsWith("eq.") ? raw.slice(3) : null;
}

// Resolve cidade/bairro/grupo das rotas territoriais com as fixtures
// (mesmo padrao declarado das ondas 26/27).
async function mockTerritoryResolution(page: Page) {
  await page.route("**/rest/v1/locations*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const wanted = eqFilter(new URL(request.url()), "geographic_path");
    const row = [CITY_ROW, ...MEMBER_ROWS].find(
      (candidate) => candidate.geographic_path === wanted,
    );
    await fulfillJson(route, row ? [row] : []);
  });

  await page.route("**/rest/v1/territorial_groups*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const url = new URL(request.url());
    const slug = eqFilter(url, "slug");
    const id = eqFilter(url, "id");
    const filtered = slug !== null || id !== null;
    const matches =
      (slug === GROUP_ROW.slug && eqFilter(url, "anchor_city_id") === CITY_ID) ||
      id === GROUP_ID;
    await fulfillJson(route, !filtered || matches ? [GROUP_ROW] : []);
  });

  await page.route("**/rest/v1/territorial_group_members*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const url = new URL(request.url());
    const groupFilter =
      eqFilter(url, "group_id") ??
      (url.searchParams.get("group_id")?.includes(GROUP_ID) ? GROUP_ID : null);
    await fulfillJson(
      route,
      groupFilter === GROUP_ID
        ? MEMBER_ROWS.map((member) => ({ locations: member }))
        : [],
    );
  });
}

test.describe("SEO onda 28 — head da busca territorial em runtime (preview)", () => {
  test.setTimeout(300_000);

  test("busca no grupo emite titulo do SSOT e canonical proprio", async ({ page }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(page, SEARCH_PATH, EXPECTED_TITLE, SEARCH_PATH, {
      logPrefix: "onda28",
    });
  });

  test("busca no grupo com ?q= mantem o mesmo head, sem a query no canonical", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(
      page,
      `${SEARCH_PATH}?q=acaraje`,
      EXPECTED_TITLE,
      SEARCH_PATH,
      { logPrefix: "onda28" },
    );
  });
});
