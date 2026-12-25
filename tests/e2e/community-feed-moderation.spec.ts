import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import {
  expectNotFoundPublicRoute,
  openPublicRoute,
} from "./support/publicRouteAssertions";

// Rota canonica territorial (territorialRoutePatterns): a forma legada
// "/comunidade/ba/..." nao existe mais no router ativo.
const COMMUNITY_ROUTE = "/ba/salvador/pituba/comunidade/feed";

/**
 * O feed so existe no router quando o modulo community sai de "paused"
 * (productModuleRegistry). Pausado: prova fail-closed. Ativo: prova o
 * contrato de moderacao ponta a ponta — a consulta do feed pede ao
 * PostgREST apenas posts publicados, nao ocultos e nao removidos, e o
 * conteudo moderado nunca renderiza.
 */
function isCommunityModuleActive(): boolean {
  const registry = readFileSync(
    resolve(process.cwd(), "src/shared/config/productModuleRegistry.ts"),
    "utf8",
  );
  const match = registry.match(/community:\s*\{\s*status:\s*"(\w+)"/);
  return match?.[1] === "active";
}

const COMMUNITY_ACTIVE = isCommunityModuleActive();

const PROFILE_ID = "2f10a5d2-2fd8-4a52-909c-4f8a5f6d1337";
const LOCATION_ID = "88a96045-ddb0-4f49-a25a-f7b61fe980c1";
const CITY_ID = "88a96045-ddb0-4f49-a25a-f7b61fe980c2";

const LOCATION_ROWS = [
  {
    id: CITY_ID,
    parent_id: null,
    type: "city",
    slug: "salvador",
    name: "Salvador",
    full_name: "Salvador, Bahia",
    geographic_path: "/br/ba/salvador",
    status: "active",
    metadata: { state_code: "BA" },
  },
  {
    id: LOCATION_ID,
    parent_id: CITY_ID,
    type: "district",
    slug: "pituba",
    name: "Pituba",
    full_name: "Pituba, Salvador, Bahia",
    geographic_path: "/br/ba/salvador/pituba",
    status: "active",
    metadata: { state_code: "BA" },
  },
];

/**
 * Fixture deterministica (mesmo desenho da spec de resiliencia):
 * registrada ANTES das rotas especificas de posts, que tem precedencia
 * no Playwright (ultima registrada vence).
 */
async function installCommunityFixtures(page: Page): Promise<void> {
  await page.route(/\/auth\/v1\/.*/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify({ user: null }),
    });
  });

  await page.route(/\/rest\/v1\/([^?]+)/, async (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/rest/v1/")[1]?.split("/")[0] ?? "";
    let rows: unknown[] = [];
    if (table === "locations") {
      const query = decodeURIComponent(url.search);
      if (query.includes("pituba") || query.includes(LOCATION_ID)) {
        rows = [LOCATION_ROWS[1]];
      } else if (query.includes("salvador") || query.includes(CITY_ID)) {
        rows = [LOCATION_ROWS[0]];
      } else {
        rows = LOCATION_ROWS;
      }
    }
    const acceptsSingle = (route.request().headers().accept ?? "").includes(
      "application/vnd.pgrst.object+json",
    );
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      headers: {
        "access-control-allow-origin": "*",
        "content-range":
          rows.length > 0 ? `0-${rows.length - 1}/${rows.length}` : "*/0",
      },
      body: JSON.stringify(acceptsSingle ? (rows[0] ?? null) : rows),
    });
  });
}

interface ModerationPostFixture {
  id: string;
  content: string;
  is_published: boolean;
  is_hidden: boolean;
  is_removed: boolean;
}

const POST_FIXTURES: ModerationPostFixture[] = [
  {
    id: "00000000-0000-4000-8000-000000000401",
    content: "Publicacao visivel da comunidade",
    is_published: true,
    is_hidden: false,
    is_removed: false,
  },
  {
    id: "00000000-0000-4000-8000-000000000402",
    content: "Publicacao OCULTA pela moderacao",
    is_published: true,
    is_hidden: true,
    is_removed: false,
  },
  {
    id: "00000000-0000-4000-8000-000000000403",
    content: "Publicacao REMOVIDA pela moderacao",
    is_published: true,
    is_hidden: false,
    is_removed: true,
  },
  {
    id: "00000000-0000-4000-8000-000000000404",
    content: "Publicacao NAO PUBLICADA da comunidade",
    is_published: false,
    is_hidden: false,
    is_removed: false,
  },
];

function toFeedRow(post: ModerationPostFixture, index: number) {
  const createdAt = new Date(
    Date.UTC(2026, 6, 14, 12, 0, 0) - index * 1000,
  ).toISOString();
  return {
    id: post.id,
    author_profile_id: PROFILE_ID,
    content: post.content,
    type: "discussao",
    location_id: LOCATION_ID,
    reach: "neighborhood",
    images: [],
    tags: [],
    likes_count: 0,
    comments_count: 0,
    confirmations_count: 0,
    is_verified: false,
    is_published: post.is_published,
    is_hidden: post.is_hidden,
    is_removed: post.is_removed,
    created_at: createdAt,
    updated_at: createdAt,
    author_profile: {
      id: PROFILE_ID,
      name: "Morador de teste",
      avatar_url: null,
      verified: true,
    },
    location: {
      id: LOCATION_ID,
      name: "Pituba",
      type: "neighborhood",
      parent_id: null,
    },
  };
}

/**
 * Simula o PostgREST de verdade: aplica os filtros `eq.` recebidos na
 * query string. Se o app parar de pedir is_hidden/is_removed, as linhas
 * moderadas voltam na resposta e o teste falha — nada e filtrado no
 * cliente pra disfarcar regressao.
 */
function applyEqFilters(
  rows: ReturnType<typeof toFeedRow>[],
  url: URL,
): ReturnType<typeof toFeedRow>[] {
  let filtered = rows;
  for (const column of ["is_published", "is_hidden", "is_removed"] as const) {
    const raw = url.searchParams.get(column);
    if (!raw?.startsWith("eq.")) continue;
    const expected = raw.slice(3) === "true";
    filtered = filtered.filter((row) => row[column] === expected);
  }
  const limit = Number(url.searchParams.get("limit"));
  if (Number.isFinite(limit) && limit > 0) filtered = filtered.slice(0, limit);
  return filtered;
}

test.describe("community feed moderation", () => {
  test("keeps the canonical feed route fail-closed while community is paused", async ({
    page,
  }) => {
    test.skip(
      COMMUNITY_ACTIVE,
      "Comunidade ativa: vale o teste de moderacao do feed.",
    );
    test.setTimeout(180_000);

    await expectNotFoundPublicRoute(page, COMMUNITY_ROUTE);
    await expect(page.locator("[data-feed-post-id]")).toHaveCount(0);
  });

  test("never renders hidden, removed or unpublished posts", async ({
    page,
  }) => {
    test.skip(
      !COMMUNITY_ACTIVE,
      "Comunidade pausada: vale o teste fail-closed.",
    );
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 390, height: 844 });

    const postsQueries: string[] = [];
    await installCommunityFixtures(page);

    // Registrada por ultimo: tem precedencia sobre o fixture generico.
    await page.route("**/rest/v1/posts**", async (route) => {
      const url = new URL(route.request().url());
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      postsQueries.push(url.search);
      const rows = applyEqFilters(POST_FIXTURES.map(toFeedRow), url);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: {
          "access-control-allow-origin": "*",
          "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}`,
        },
        body: JSON.stringify(rows),
      });
    });

    await openPublicRoute(page, COMMUNITY_ROUTE, {
      waitUntil: "domcontentloaded",
      dismissConsent: true,
    });

    const feedPosts = page.locator("[data-feed-post-id]");
    await expect(feedPosts).toHaveCount(1, { timeout: 45_000 });
    await expect(feedPosts.first()).toHaveAttribute(
      "data-feed-post-id",
      POST_FIXTURES[0].id,
    );

    const bodyText = await page.locator("body").innerText();
    expect(bodyText).toContain("Publicacao visivel da comunidade");
    expect(bodyText).not.toContain("OCULTA pela moderacao");
    expect(bodyText).not.toContain("REMOVIDA pela moderacao");
    expect(bodyText).not.toContain("NAO PUBLICADA da comunidade");

    // O contrato de moderacao viaja na consulta: pelo menos uma busca do
    // feed pediu os tres filtros ao PostgREST.
    const moderationQuery = postsQueries.find(
      (search) =>
        search.includes("is_published=eq.true") &&
        search.includes("is_hidden=eq.false") &&
        search.includes("is_removed=eq.false"),
    );
    expect(
      moderationQuery,
      "feed query must carry the moderation visibility filters",
    ).toBeTruthy();
  });
});
