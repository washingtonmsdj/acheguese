import { test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { expectOwnHead } from "./seo-runtime-head-helper";

// Onda 27: prova de RUNTIME (preview servido + Chromium real) das
// superficies territoriais de modulo horizontal — mapa e perto-de-mim
// DENTRO do territorio. E a ultima familia de head que so tinha trava
// estatica; com ela provada, a familia de head em runtime esta completa
// (ondas 24 + 25 + 26 + 27).
//
// As duas superficies passam pelo mesmo TerritorialLayout e pelo mesmo
// TerritorialSEO das superficies da onda 26; os slugs mapa/perto-de-mim
// sao capacidades horizontais SEM dono de modulo na policy
// (territorialSeoPolicy: slugs sem dono seguem PUBLIC_ROBOTS,
// indexaveis por desenho) e estao no sitemap. O titulo esperado e o do
// SSOT buildTerritorialMetadata pro grupo com modulo:
//   "Achegue-se <Grupo> | <Rotulo> em <Cidade>"
// com rotulos 'Mapa' e 'Perto de mim' do MODULE_COPY.
//
// Diferenca pras ondas anteriores: mapa/perto-de-mim tem chaves de
// rollout no layout (moduleKeysBySlug), entao a disponibilidade do
// grupo (GroupAvailabilityService) consulta module_rollouts. A fixture
// declara rollout ATIVO pros 4 membros oficiais no module_key pedido —
// disponibilidade "full", o caminho real de lancamento; layout, SEO,
// paginas do portal e emissao do head sao 100% codigo real do produto.
//
// Superficies e heads esperados:
//   /ba/salvador/complexo-do-nordeste-de-amaralina/mapa
//     -> "Achegue-se Complexo do Nordeste de Amaralina | Mapa em Salvador"
//   /ba/salvador/complexo-do-nordeste-de-amaralina/perto-de-mim
//     -> "Achegue-se Complexo do Nordeste de Amaralina | Perto de mim em Salvador"

const FIXTURE_TS = "2026-01-01T00:00:00.000Z";
const CITY_ID = "fixture-city-salvador";
const GROUP_ID = "fixture-group-complexo";
const GROUP_PATH = "/ba/salvador/complexo-do-nordeste-de-amaralina";
const MAP_PATH = `${GROUP_PATH}/mapa`;
const NEARBY_PATH = `${GROUP_PATH}/perto-de-mim`;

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
  description: "Fixture declarada da prova de runtime da onda 27.",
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
// (mesmo padrao declarado da onda 26).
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

// Disponibilidade do grupo pros modulos horizontais: rollout ATIVO de
// cada membro oficial no module_key que a consulta pedir (batch
// findByModuleAndLocations usa location_id=in.(...); a heranca
// findByModuleAndLocation usa location_id=eq....). Sem esta fixture a
// disponibilidade cairia pra "none" e o layout renderizaria o banner de
// modulo indisponivel em vez das paginas do portal.
async function mockGroupRollouts(page: Page) {
  await page.route("**/rest/v1/module_rollouts*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const url = new URL(request.url());
    const moduleKey = eqFilter(url, "module_key") ?? "business";
    const locationParam = url.searchParams.get("location_id") ?? "";
    const wantedIds = locationParam.startsWith("in.(")
      ? locationParam.slice(4, -1).split(",")
      : locationParam.startsWith("eq.")
        ? [locationParam.slice(3)]
        : MEMBER_ROWS.map((member) => member.id as string);
    const rows = MEMBER_ROWS.filter((member) =>
      wantedIds.includes(member.id as string),
    ).map((member) => ({
      id: `fixture-rollout-${moduleKey}-${member.id as string}`,
      module_key: moduleKey,
      location_id: member.id,
      status: "active",
      config: null,
      created_at: FIXTURE_TS,
      updated_at: FIXTURE_TS,
    }));
    await fulfillJson(route, rows);
  });
}

async function mockPortalSurfaces(page: Page) {
  await mockTerritoryResolution(page);
  await mockGroupRollouts(page);
}

test.describe("SEO onda 27 — head territorial horizontal em runtime (preview)", () => {
  test.setTimeout(300_000);

  test("mapa no grupo emite titulo do SSOT e canonical proprio", async ({ page }) => {
    await mockPortalSurfaces(page);
    await expectOwnHead(
      page,
      MAP_PATH,
      "Achegue-se Complexo do Nordeste de Amaralina | Mapa em Salvador",
      MAP_PATH,
      { logPrefix: "onda27" },
    );
  });

  test("perto-de-mim no grupo emite titulo do SSOT e canonical proprio", async ({
    page,
  }) => {
    await mockPortalSurfaces(page);
    await expectOwnHead(
      page,
      NEARBY_PATH,
      "Achegue-se Complexo do Nordeste de Amaralina | Perto de mim em Salvador",
      NEARBY_PATH,
      { logPrefix: "onda27" },
    );
  });
});
