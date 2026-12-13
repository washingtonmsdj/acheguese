import { test, expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { expectOwnHead } from "./seo-runtime-head-helper";

// Onda 30: prova de RUNTIME (preview servido + Chromium real) do
// CONTEUDO do JSON-LD do detalhe de empresa — o ultimo emissor
// territorial sem prova de conteudo. A onda 26 provou titulo e
// canonical da pagina; ninguem provava o que o <script ld+json> do
// BusinessSEO entrega pro crawler: o LocalBusiness montado do
// snapshot (endereco, geo, horarios, pagamento, nota agregada) e o
// BreadcrumbList Inicio -> Empresas -> empresa.
//
// O emissor e o BusinessSEO (src/core/business/components/seo):
//   - LocalBusiness: nome/descricao/categoria do snapshot; imagem =
//     banner (ou og-image padrao); url/@id = URL canonica da pagina;
//     address PostalAddress com streetAddress do addressText e
//     cidade/UF dos parametros de rota; geo so com latitude/longitude
//     finitas na faixa; openingHours formatado "Mo 07:00-19:00" so
//     de dias abertos com horario valido; paymentAccepted = formas
//     de pagamento unidas; aggregateRating SO com nota em [1,5] E
//     reviewCount > 0 (nota 0/sem avaliacao nao inventa reputacao).
//   - Contato (telephone/email) NAO nasce do snapshot publico: o
//     PublicSnapshotRpcService zera phone/whatsapp/email na
//     normalizacao publica e o contato so volta pelo canal com
//     visibilidade autenticada (EntityContactService). Visitante
//     anonimo nao recebe contato no JSON-LD — contrato de
//     privacidade provado aqui pela AUSENCIA dos campos.
//   - BreadcrumbList: Inicio (origem publica), "Empresas" na
//     listagem da cidade (buildBusinessCityListingUrl, o SSOT) e a
//     empresa na URL canonica.
//
// Defeito achado por esta onda (vermelho na sonda): o
// parseBusinessTerritoryFromUrl do BusinessSEO assumia URL
// module-first (/empresas/:estado/:cidade/...), forma que nenhuma
// rota do app constroi — a canonica e territory-first
// (/:estado/:cidade/:territorio/empresas/:slug). O parser lia o
// SLUG como "estado" e a cidade vinha vazia: o ramo da listagem da
// cidade era codigo morto e o item "Empresas" do breadcrumb caia
// sempre pro fallback generico "/empresas". Correcao na raiz: o
// parser reconhece a forma territory-first (estado/cidade antes do
// segmento do modulo).
//
// As fixtures sao as declaradas da onda 26 (PostgREST) com o
// snapshot enriquecido declarado: telefone/email/site/horarios/
// formas de pagamento/nota — tudo dado ficticio de fixture, nenhum
// dado real de empresa.

const ORIGIN = "https://acheguese.com.br";
const GROUP_PATH = "/ba/salvador/complexo-do-nordeste-de-amaralina";
const BUSINESS_SLUG = "padaria-fixture";
const BUSINESS_PATH = `${GROUP_PATH}/empresas/${BUSINESS_SLUG}`;
const FIXTURE_TS = "2026-01-01T00:00:00.000Z";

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

function businessRow(partial: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "fixture-business-padaria",
    profile_id: "fixture-profile-padaria",
    name: "Padaria Fixture",
    slug: BUSINESS_SLUG,
    category: "Padaria",
    description: "Empresa ficticia declarada para a prova de JSON-LD da onda 30.",
    logo_url: null,
    banner_url: null,
    formas_pagamento: [],
    modos_atendimento: ["presencial"],
    tem_delivery: false,
    is_premium: false,
    status: "active",
    metadata: {},
    address: {
      street: "Rua Fixture",
      number: "100",
      neighborhood: "Nordeste de Amaralina",
      city: "Salvador",
      state: "BA",
      latitude: -13.00912935,
      longitude: -38.47367582,
    },
    business_address: "Rua Fixture, 100",
    location: {
      name: "Nordeste de Amaralina",
      full_name: "Nordeste de Amaralina, Salvador - BA",
    },
    geographic_path: "/br/ba/salvador/complexo-do-nordeste-de-amaralina",
    ...partial,
  };
}

function snapshot(
  institutional: Record<string, unknown>,
  description: string,
): Record<string, unknown> {
  return {
    identity: {
      profileId: "fixture-profile-padaria",
      businessId: null,
      slug: BUSINESS_SLUG,
      displayName: "Padaria Fixture",
      canonicalBusinessUrl: BUSINESS_PATH,
    },
    institutional,
    verticals: {
      activeVerticals: [],
      primaryVertical: null,
      canonicalVerticalUrl: null,
      verticalPublicUrls: {},
    },
    gastronomyPreview: [],
    seo: {
      title: "Padaria Fixture | Achegue-se",
      description,
      canonical: BUSINESS_PATH,
      robots:
        "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
      schemaType: "LocalBusiness",
      hasLocalBusinessSchema: true,
      hasRestaurantSchema: false,
    },
  };
}

// Snapshot completo: contato, site, horarios, pagamento e nota.
const ENRICHED_SNAPSHOT = snapshot(
  {
    name: "Padaria Fixture",
    description: "Empresa ficticia declarada para a prova de JSON-LD da onda 30.",
    category: "Padaria",
    photos: [],
    addressText: "Rua Fixture, 100",
    locationText: "Nordeste de Amaralina, Salvador - BA",
    phone: "+55 71 4002-8922",
    email: "contato@padaria-fixture.example",
    website: "https://padaria-fixture.example.com.br",
    openStatus: { open: null, todayHours: null },
    openingHours: {
      segunda: { open: "07:00", close: "19:00" },
      terca: { open: "07:00", close: "19:00" },
      quarta: { open: "07:00", close: "19:00" },
      quinta: { open: "07:00", close: "19:00" },
      sexta: { open: "07:00", close: "19:00" },
      sabado: { open: "07:00", close: "13:00" },
      domingo: { closed: true },
    },
    rating: 4.8,
    reviewCount: 37,
    business: businessRow({
      banner_url: "https://fixture.example/padaria-fixture-banner.webp",
      formas_pagamento: ["Pix", "Cartão de crédito"],
    }),
  },
  "Empresa ficticia declarada para a prova de JSON-LD da onda 30.",
);

// Snapshot minimo (a forma da onda 26): sem contato/site/horarios/
// pagamento, nota 0 e nenhuma avaliacao.
const MINIMAL_SNAPSHOT = snapshot(
  {
    name: "Padaria Fixture",
    description: "Empresa ficticia declarada para a prova de head da onda 26.",
    category: "Padaria",
    photos: [],
    addressText: "Rua Fixture, 100",
    locationText: "Nordeste de Amaralina, Salvador - BA",
    openStatus: { open: null, todayHours: null },
    rating: 0,
    reviewCount: 0,
    business: businessRow({}),
  },
  "Empresa ficticia declarada para a prova de head da onda 26.",
);

async function mockBusinessDetail(page: Page, snap: Record<string, unknown>) {
  await page.route("**/rest/v1/public_business_search*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const slug = eqFilter(new URL(request.url()), "slug");
    await fulfillJson(
      route,
      slug === BUSINESS_SLUG
        ? [
            {
              profile_id: "fixture-profile-padaria",
              slug: BUSINESS_SLUG,
              is_premium: false,
              location: {
                geographic_path:
                  "/br/ba/salvador/complexo-do-nordeste-de-amaralina",
              },
            },
          ]
        : [],
    );
  });

  await page.route(
    "**/rest/v1/rpc/get_public_business_snapshot_by_slug*",
    async (route) => {
      await fulfillJson(route, snap);
    },
  );
}

type JsonLdObject = Record<string, unknown> & { "@type"?: string };

// Le e PARSEIA todos os scripts ld+json do DOM renderizado (mesmo
// padrao da onda 29). Script que nao parseia derruba a prova.
async function readJsonLd(page: Page): Promise<JsonLdObject[]> {
  const raw = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll('script[type="application/ld+json"]'),
    ).map((script) => script.textContent ?? ""),
  );
  return raw.map((text, index) => {
    try {
      return JSON.parse(text) as JsonLdObject;
    } catch {
      throw new Error(`script ld+json #${index} nao parseia: ${text.slice(0, 120)}`);
    }
  });
}

function byType(scripts: JsonLdObject[], type: string): JsonLdObject[] {
  return scripts.filter((script) => script["@type"] === type);
}

// Espera o JSON-LD ESTABILIZADO: LocalBusiness + BreadcrumbList
// presentes (o BusinessSEO so monta com o snapshot resolvido).
async function expectBusinessJsonLd(page: Page): Promise<JsonLdObject[]> {
  let scripts: JsonLdObject[] = [];
  await expect
    .poll(
      async () => {
        scripts = await readJsonLd(page);
        const types = scripts.map((script) => script["@type"]);
        return types.includes("LocalBusiness") && types.includes("BreadcrumbList")
          ? types.join(",")
          : "";
      },
      { timeout: 90_000 },
    )
    .not.toBe("");
  console.log(
    `[onda30] ${BUSINESS_PATH} ->`,
    JSON.stringify(scripts.map((script) => script["@type"])),
  );
  return scripts;
}

function expectBreadcrumb(
  scripts: JsonLdObject[],
  canonicalUrl: string,
) {
  const breadcrumbs = byType(scripts, "BreadcrumbList");
  expect(breadcrumbs, "exatamente um BreadcrumbList").toHaveLength(1);
  expect(breadcrumbs[0]).toEqual({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${ORIGIN}/` },
      {
        "@type": "ListItem",
        position: 2,
        name: "Empresas",
        // Listagem da cidade pelo SSOT buildBusinessCityListingUrl —
        // NAO o fallback generico "/empresas" (defeito desta onda).
        item: `${ORIGIN}/ba/salvador/empresas`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: "Padaria Fixture",
        item: canonicalUrl,
      },
    ],
  });
}

const EXPECTED_ADDRESS = {
  "@type": "PostalAddress",
  streetAddress: "Rua Fixture, 100",
  addressLocality: "Salvador",
  addressRegion: "BA",
  addressCountry: "BR",
};

const EXPECTED_GEO = {
  "@type": "GeoCoordinates",
  latitude: -13.00912935,
  longitude: -38.47367582,
};

test.describe("SEO onda 30 — JSON-LD do detalhe de empresa em runtime (preview)", () => {
  test.setTimeout(300_000);

  test("snapshot completo emite LocalBusiness integral, sem contato publico", async ({
    page,
  }) => {
    await mockBusinessDetail(page, ENRICHED_SNAPSHOT);
    await expectOwnHead(page, BUSINESS_PATH, "Padaria Fixture | Achegue-se", BUSINESS_PATH, {
      logPrefix: "onda30",
    });
    const canonicalUrl = `${new URL(page.url()).origin}${BUSINESS_PATH}`;
    const scripts = await expectBusinessJsonLd(page);
    expect(scripts).toHaveLength(2);

    const businesses = byType(scripts, "LocalBusiness");
    expect(businesses, "exatamente um LocalBusiness").toHaveLength(1);
    expect(businesses[0]).toEqual({
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Padaria Fixture",
      description: "Empresa ficticia declarada para a prova de JSON-LD da onda 30.",
      image: "https://fixture.example/padaria-fixture-banner.webp",
      url: canonicalUrl,
      "@id": canonicalUrl,
      category: "Padaria",
      address: EXPECTED_ADDRESS,
      sameAs: ["https://padaria-fixture.example.com.br"],
      geo: EXPECTED_GEO,
      openingHours: [
        "Mo 07:00-19:00",
        "Tu 07:00-19:00",
        "We 07:00-19:00",
        "Th 07:00-19:00",
        "Fr 07:00-19:00",
        "Sa 07:00-13:00",
      ],
      paymentAccepted: "Pix, Cartão de crédito",
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: 4.8,
        reviewCount: 37,
        bestRating: 5,
        worstRating: 1,
      },
    });
    // Contrato de privacidade do snapshot publico: o fixture TEM
    // telefone e email, mas a normalizacao publica os zera e o
    // contato so volta pelo canal autenticado com visibilidade —
    // anonimo nao recebe telephone/email no JSON-LD.
    expect(businesses[0].telephone, "sem telephone no snapshot publico").toBeUndefined();
    expect(businesses[0].email, "sem email no snapshot publico").toBeUndefined();

    expectBreadcrumb(scripts, canonicalUrl);
  });

  test("snapshot minimo nao inventa reputacao, horario nem pagamento", async ({
    page,
  }) => {
    await mockBusinessDetail(page, MINIMAL_SNAPSHOT);
    await expectOwnHead(page, BUSINESS_PATH, "Padaria Fixture | Achegue-se", BUSINESS_PATH, {
      logPrefix: "onda30",
    });
    const canonicalUrl = `${new URL(page.url()).origin}${BUSINESS_PATH}`;
    const scripts = await expectBusinessJsonLd(page);
    expect(scripts).toHaveLength(2);

    const businesses = byType(scripts, "LocalBusiness");
    expect(businesses, "exatamente um LocalBusiness").toHaveLength(1);
    // Igualdade profunda do objeto inteiro: qualquer campo a mais
    // (aggregateRating de nota 0, openingHours vazio, sameAs sem
    // site) derruba a prova — emissao condicional fail-closed.
    expect(businesses[0]).toEqual({
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Padaria Fixture",
      description: "Empresa ficticia declarada para a prova de head da onda 26.",
      image: `${ORIGIN}/og-image.png`,
      url: canonicalUrl,
      "@id": canonicalUrl,
      category: "Padaria",
      address: EXPECTED_ADDRESS,
      geo: EXPECTED_GEO,
    });

    expectBreadcrumb(scripts, canonicalUrl);
  });
});
