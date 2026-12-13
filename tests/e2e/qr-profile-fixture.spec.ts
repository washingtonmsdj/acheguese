import { expect, test, type Page } from "@playwright/test";
import {
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
  readTitle,
} from "./support/publicRouteAssertions";

// Onda E2E 19: as superfícies de resolução da onda 11 — /u/:username
// (ProfilePublicRoute) e /q/:token (QrResolverPage) — agora
// RESOLVIDAS, com backend simulado por fixture de PostgREST
// (interceptação de rota do Playwright), a técnica da onda 18.
// A onda 11 provou as duas SEM backend: /u caía no erro de carga
// (o getByUsername LANÇA no erro do PostgREST) e o 404 "Perfil
// não encontrado" NÃO podia aparecer; /q com token desconhecido
// mostrava "QR Code não encontrado". Faltava o outro lado:
//
// Contratos medidos na fonte e na sonda da onda (Chromium real
// contra o preview do dist em cache, log e2e-onda19-run1-sonda.log):
//
// - /u: GET /rest/v1/public_profiles?select=*&username=eq.<username>
//   (maybeSingle). Linha personal -> ProfilePublicPage (página
//   própria, com <main>): nome como H1, @username, bio, selo
//   "Perfil público", localização pública e "desde <mês/ano>".
//   Zero linhas (406 PGRST116 -> data = null) -> o 404 honesto
//   "Perfil não encontrado", que sem backend seria mentira.
//   Linha de tipo business -> o MESMO 404 (a rota /u é exclusiva
//   de perfil pessoal; tipo não-pessoal não ganha página nem
//   redirect — a URL fica).
// - /q: GET /rest/v1/qr_codes?select=*&token=eq.<token> (single),
//   DUAS vezes (resolveToken + getByToken) e, no sucesso, POST
//   /rest/v1/qr_code_scans (registro do scan, não bloqueia).
//   Token ativo com canonical_url relativo -> redirect REAL via
//   window.location.assign pro destino (a URL final é a do
//   destino, não a do /q). Token inativo -> "QR Code inativo" na
//   própria rota. Destino externo fora das origens permitidas ->
//   "Destino do QR Code bloqueado por segurança", sem sair da
//   rota (portão do safeRedirect provado de ponta a ponta).

const PROFILE_ID = "33333333-3333-4333-8333-333333333333";
const QR_ID = "44444444-4444-4444-8444-444444444444";
const PERSONAL_USERNAME = "maria-clara-onda19";
const BUSINESS_USERNAME = "loja-onda19";
const PROFILE_NAME = "Maria Clara Souza";
const PROFILE_BIO = "Costureira do Complexo do Nordeste de Amaralina.";

function profileRow(profileType: string, username: string) {
  return {
    id: PROFILE_ID,
    user_id: "55555555-5555-4555-8555-555555555555",
    profile_type: profileType,
    name: PROFILE_NAME,
    display_name: PROFILE_NAME,
    username,
    handle: username,
    slug: null,
    bio: PROFILE_BIO,
    avatar_url: null,
    city: "Salvador",
    neighborhood: null,
    state: "BA",
    location_id: null,
    public_location_visibility: "city_only",
    public_city: "Salvador",
    public_state: "BA",
    public_neighborhood: null,
    reputation: null,
    pontos: 0,
    verified: true,
    verified_at: "2024-04-01T00:00:00.000Z",
    website: null,
    is_active: true,
    created_at: "2024-03-10T12:00:00.000Z",
    updated_at: "2024-03-10T12:00:00.000Z",
  };
}

function qrRow(token: string, overrides: Record<string, unknown> = {}) {
  return {
    id: QR_ID,
    token,
    entity_type: "profile",
    entity_id: PROFILE_ID,
    canonical_url: "/como-funciona",
    short_url: null,
    campaign_id: null,
    owner_profile_id: PROFILE_ID,
    is_active: true,
    is_dynamic: true,
    style_variant: "basic",
    destination_variant: "canonical",
    metadata: null,
    created_at: "2024-03-10T12:00:00.000Z",
    updated_at: "2024-03-10T12:00:00.000Z",
    ...overrides,
  };
}

const NO_ROWS = JSON.stringify({
  code: "PGRST116",
  details: "The result contains 0 rows",
  hint: null,
  message: "JSON object requested, multiple (or no) rows returned",
});

async function installResolutionFixture(page: Page) {
  await page.route("**/rest/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;

    if (path.endsWith("/public_profiles")) {
      const username = url.searchParams.get("username");
      if (username === `eq.${PERSONAL_USERNAME}`) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(profileRow("personal", PERSONAL_USERNAME)),
        });
      }
      if (username === `eq.${BUSINESS_USERNAME}`) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(profileRow("business", BUSINESS_USERNAME)),
        });
      }
      // maybeSingle sem linhas: 406/PGRST116 -> data = null.
      return route.fulfill({
        status: 406,
        contentType: "application/json",
        body: NO_ROWS,
      });
    }

    if (path.endsWith("/qr_codes")) {
      const token = url.searchParams.get("token");
      if (token === "eq.tokenvalido19") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(qrRow("tokenvalido19")),
        });
      }
      if (token === "eq.tokeninativo19") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(qrRow("tokeninativo19", { is_active: false })),
        });
      }
      if (token === "eq.tokenexterno19") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            qrRow("tokenexterno19", {
              canonical_url: "https://example.com/fora",
            }),
          ),
        });
      }
      // single() sem linhas: 406/PGRST116 -> erro no serviço.
      return route.fulfill({
        status: 406,
        contentType: "application/json",
        body: NO_ROWS,
      });
    }

    if (path.endsWith("/qr_code_scans")) {
      // Registro do scan (insert + single): 201 com a linha.
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: "66666666-6666-4666-8666-666666666666",
        }),
      });
    }

    if (request.method() === "GET" || request.method() === "HEAD") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
}

test.describe("qr resolver and public profile with a PostgREST fixture", () => {
  test.setTimeout(300_000);

  test("/u resolved by the fixture renders the real personal profile page", async ({
    page,
  }) => {
    await installResolutionFixture(page);
    await openPublicRoute(page, `/u/${PERSONAL_USERNAME}`, {
      dismissConsent: true,
    });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Perfil público/i);
    const text = await readBodyText(page);
    expect(text).toMatch(new RegExp(`@${PERSONAL_USERNAME}`));
    expect(text).toMatch(/Costureira do Complexo do Nordeste de Amaralina\./i);
    expect(text).toMatch(/Salvador \/ BA/i);
    expect(text).toMatch(/março de 2024/i);
    expect(text).toMatch(/Identidade verificada no Achegue-se\./i);
    // Resolvido, nenhum dos estados da onda 11 pode aparecer.
    expect(text).not.toMatch(/Perfil não encontrado/i);
    expect(text).not.toMatch(/Não foi possível carregar o perfil/i);
    expect(text).not.toMatch(/Carregando perfil/i);
    expect(page.url()).toContain(`/u/${PERSONAL_USERNAME}`);
    expect(await readTitle(page)).toBe(
      `${PROFILE_NAME} | Perfil público no Achegue-se`,
    );

    await expect(
      page.getByRole("heading", { name: PROFILE_NAME }),
    ).toBeVisible({ timeout: 30_000 });
    // A página real do perfil tem landmark <main> próprio —
    // diferente dos estados de erro/404 da rota (medidos sem main
    // na onda 11).
    await expect
      .poll(() => hasMainLandmark(page, "main"), { timeout: 30_000 })
      .toBe(true);
  });

  test("/u answered 0 rows by the fixture renders the honest 404", async ({
    page,
  }) => {
    await installResolutionFixture(page);
    await openPublicRoute(page, "/u/desconhecido-onda19", {
      dismissConsent: true,
    });

    // Com backend respondendo zero linhas, o 404 é a verdade —
    // é este o estado que a onda 11 travou como IMPOSSÍVEL sem
    // backend.
    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Perfil não encontrado/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/404/);
    expect(text).toMatch(
      /Este identificador não corresponde a um perfil pessoal público\./i,
    );
    // 404 não é erro de carga: os dois estados são distintos.
    expect(text).not.toMatch(/Não foi possível carregar o perfil/i);
    expect(text).not.toMatch(/Não conseguimos consultar os dados agora/i);
    expect(page.url()).toContain("/u/desconhecido-onda19");

    await expect(
      page.getByRole("link", { name: /Voltar para início/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/u with a business profile in the fixture is not served on /u", async ({
    page,
  }) => {
    await installResolutionFixture(page);
    await openPublicRoute(page, `/u/${BUSINESS_USERNAME}`, {
      dismissConsent: true,
    });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Perfil não encontrado/i);
    const text = await readBodyText(page);
    // A linha existe no banco, mas o tipo business não ganha
    // página em /u: nada do perfil renderiza e não há redirect.
    expect(text).not.toMatch(/Perfil público/i);
    expect(text).not.toMatch(
      /Costureira do Complexo do Nordeste de Amaralina\./i,
    );
    expect(page.url()).toContain(`/u/${BUSINESS_USERNAME}`);

    await expect(
      page.getByRole("heading", { name: PROFILE_NAME }),
    ).toHaveCount(0);
  });

  test("/q with a valid token redirects to the canonical destination", async ({
    page,
  }) => {
    await installResolutionFixture(page);
    await openPublicRoute(page, "/q/tokenvalido19", {
      dismissConsent: true,
    });

    // O redirect é navegação real (window.location.assign): a
    // URL final é a do destino relativo da fixture.
    await expect
      .poll(() => page.url(), { timeout: 120_000 })
      .toContain("/como-funciona");
    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Primeiro você conhece/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/Como funciona/i);
    expect(text).not.toMatch(/QR Code Inválido/i);
    expect(text).not.toMatch(/Processando QR Code/i);
    expect(await readTitle(page)).toBe("Como funciona | Achegue-se");
  });

  test("/q with an inactive token stays on the route with the inactive error", async ({
    page,
  }) => {
    await installResolutionFixture(page);
    await openPublicRoute(page, "/q/tokeninativo19", {
      dismissConsent: true,
    });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/QR Code inativo/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/QR Code Inválido/i);
    // Inativo é distinto de inexistente (onda 11).
    expect(text).not.toMatch(/QR Code não encontrado/i);
    expect(page.url()).toContain("/q/tokeninativo19");

    await expect(
      page.getByRole("heading", { name: "QR Code Inválido" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("link", { name: /Voltar para página inicial/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/q with an external destination is blocked by the safe-redirect gate", async ({
    page,
  }) => {
    await installResolutionFixture(page);
    await openPublicRoute(page, "/q/tokenexterno19", {
      dismissConsent: true,
    });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Destino do QR Code bloqueado por segurança/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/QR Code Inválido/i);
    // O portão segurou: a página nunca saiu da rota do /q.
    expect(page.url()).toContain("/q/tokenexterno19");
    expect(page.url()).not.toContain("example.com");
  });
});
