import { expect, test, type Locator, type Page } from "@playwright/test";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import {
  bootstrapFixtureSession,
  bootstrapProtectedPreviewAccess,
  hasE2EUserCredentials,
  requireE2EUserCredentials,
} from "./helpers/auth";
import {
  BUSINESS_FIXTURE_CLEANUP_STATUSES,
  planBusinessFixtureCleanup,
} from "./helpers/businessFixtureCleanup";

const FIXTURE_MARKER = "account-authenticated-e2e";
const BUSINESS_PREFIX = "G6 E2E Empresa Canonica";

test.setTimeout(180_000);

type BusinessDeactivateResult = {
  success: boolean;
  error?: string;
};

async function chooseEnabledOption(
  page: Page,
  trigger: Locator,
  preferredPatterns: RegExp[] = [],
): Promise<string> {
  await expect(trigger).toBeVisible({ timeout: 20_000 });
  await expect(trigger).toBeEnabled({ timeout: 30_000 });
  await trigger.click();

  const options = page.locator('[role="option"]:visible');
  await expect(options.first()).toBeVisible({ timeout: 15_000 });

  const count = await options.count();
  const enabled: Array<{ locator: Locator; label: string }> = [];

  for (let index = 0; index < count; index += 1) {
    const option = options.nth(index);
    const label = (await option.textContent())?.trim() ?? "";
    const ariaDisabled = await option.getAttribute("aria-disabled");
    const dataDisabled = await option.getAttribute("data-disabled");
    if (!label || ariaDisabled === "true" || dataDisabled !== null) continue;
    enabled.push({ locator: option, label });
  }

  if (enabled.length === 0) {
    throw new Error("Nenhuma opcao territorial habilitada.");
  }

  const selected =
    enabled.find(({ label }) =>
      preferredPatterns.some((pattern) => pattern.test(label)),
    ) ?? enabled[0];

  await selected.locator.click();
  return selected.label;
}

async function fillBusinessTerritory(page: Page) {
  // Use the TerritorialSelector's stable public trigger IDs instead of role
  // ordering. Each cascade stage may temporarily swap the trigger for a loader.
  const state = page.locator("#territorial-state");
  await chooseEnabledOption(page, state, [/bahia/i, /^ba$/i]);
  await expect(state).not.toContainText(/selecione o estado/i);

  const city = page.locator("#territorial-city");
  await chooseEnabledOption(page, city, [/salvador/i]);
  await expect(city).not.toContainText(/selecione a cidade/i);

  const district = page.locator("#territorial-neighborhood");
  await chooseEnabledOption(page, district, [/Nordeste de Amaralina/i]);
  await expect(district).not.toContainText(/selecione (o bairro|o distrito)/i);

  // TerritorialSelector propagates location_id through a React effect after the
  // visible selection changes. The summary is rendered only after that callback
  // has supplied locationData to the form owner, so it is the deterministic
  // readiness signal before submitting step 2.
  await expect(page.getByText(/Página principal em/i)).toBeVisible({
    timeout: 20_000,
  });
}

async function assertDedicatedFixture(
  client: Awaited<ReturnType<typeof bootstrapFixtureSession>>,
) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw error ?? new Error("Fixture autenticada nao retornou usuario.");
  }

  const marker =
    data.user.app_metadata?.acheguese_fixture ??
    data.user.user_metadata?.acheguese_fixture;

  expect(marker).toBe(FIXTURE_MARKER);
  expect(data.user.email).toMatch(/@tests\.acheguese\.com\.br$/i);
  return data.user;
}

async function deactivateBusinessFixture(
  client: Awaited<ReturnType<typeof bootstrapFixtureSession>>,
  profileId: string,
): Promise<void> {
  const result = await invokeSupabaseBroker<
    BusinessDeactivateResult,
    "deactivateBusiness"
  >({
    action: "deactivateBusiness",
    client,
    functionName: "profile-rpc",
    noDataMessage: "Business fixture cleanup broker returned no data",
    params: { profileId },
    serviceName: "BusinessLifecycleE2E",
    timeoutMs: 25_000,
  });

  if (!result.success) {
    throw new Error(result.error ?? "Business fixture cleanup broker failed");
  }
}

async function cleanupBusinessFixtures(
  client: Awaited<ReturnType<typeof bootstrapFixtureSession>>,
) {
  // Only fixtures that still need deactivation: selecting by name prefix
  // alone re-fed every already-inactive fixture from prior runs back to
  // the broker (88 successful deactivateBusiness calls in ~3min) until
  // the 180s test timeout. Terminal fixtures are excluded here and again
  // in planBusinessFixtureCleanup (dedupe + per-cleanup cap).
  const { data: businesses, error } = await client
    .from("business_data")
    .select("profile_id, business_name, status")
    .ilike("business_name", `${BUSINESS_PREFIX}%`)
    .in("status", [...BUSINESS_FIXTURE_CLEANUP_STATUSES]);

  if (error) throw error;

  const plan = planBusinessFixtureCleanup(businesses ?? [], BUSINESS_PREFIX);

  for (const business of plan.toDeactivate) {
    // Business + Profile form one broker-owned lifecycle boundary. Cleanup must
    // use the same authenticated command as the product, including for stale
    // fixtures left partially cleaned by an interrupted/older run. A success
    // here is final for this fixture: it is never re-selected while inactive.
    await deactivateBusinessFixture(client, business.profile_id);
  }

  if (plan.deferred.length > 0) {
    // Bounded drain: fail fast with the exact backlog instead of issuing
    // unbounded serial broker calls until the test timeout. Each run
    // deactivates one capped batch, so re-running converges.
    throw new Error(
      `Cleanup parcial: ${plan.toDeactivate.length} fixture(s) desativada(s), ` +
        `${plan.deferred.length} ativa(s) restante(s) acima do teto por cleanup; ` +
        "reexecute para drenar o restante.",
    );
  }

  const { data: remaining, error: remainingError } = await client
    .from("business_data")
    .select("profile_id")
    .ilike("business_name", `${BUSINESS_PREFIX}%`)
    .eq("status", "active");
  if (remainingError) throw remainingError;
  expect(remaining ?? []).toEqual([]);
}

function businessHeading(page: Page, businessName: string) {
  return page.getByRole("heading", {
    name: businessName,
    exact: true,
    level: 2,
  });
}

test.describe("Business lifecycle — fixture autenticada remota", () => {
  test.skip(
    !hasE2EUserCredentials(),
    "E2E Business exige a fixture remota E2E_USER_EMAIL/E2E_USER_PASSWORD.",
  );

  test("cria, edita, publica, gerencia e limpa empresa pelo owner", async ({
    page,
  }) => {
    const credentials = requireE2EUserCredentials();
    await page.context().clearCookies();
    await bootstrapProtectedPreviewAccess(page);
    await page.goto("/central/empresas", { waitUntil: "domcontentloaded" });

    const client = await bootstrapFixtureSession(
      page,
      credentials.email,
      credentials.password,
    );
    await assertDedicatedFixture(client);
    await cleanupBusinessFixtures(client);

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const originalName = `${BUSINESS_PREFIX} ${suffix}`;
    const renamedName = `${originalName} Atualizada`;

    try {
      await page.goto("/central/empresas/nova", {
        waitUntil: "domcontentloaded",
      });
      await expect(
        page.getByRole("heading", { name: /^Cadastrar empresa$/i }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(page.getByLabel("Etapa 1 de 5")).toBeVisible();

      await page.locator("#name").fill(originalName);
      await page.locator("#category").getByText("Serviços", { exact: true }).click();
      await page
        .locator("#description")
        .fill("Fixture tecnica G6 para certificacao do lifecycle Business.");
      await page.getByRole("button", { name: "Continuar" }).click();

      await expect(
        page.getByRole("heading", { name: "Localização", exact: true }),
      ).toBeVisible({ timeout: 20_000 });
      await fillBusinessTerritory(page);
      await page.getByRole("button", { name: "Continuar" }).click();

      await expect(
        page.getByRole("heading", { name: "Contato e horário", exact: true }),
      ).toBeVisible({ timeout: 20_000 });
      await page.locator("#phone").fill("(71) 99999-9999");
      await page.getByRole("button", { name: "Continuar" }).click();

      await expect(
        page.getByRole("heading", { name: "Fotos", exact: true }),
      ).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Revisar" }).click();

      await expect(
        page.getByRole("heading", { name: "Revisar e publicar", exact: true }),
      ).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Publicar empresa" }).click();

      await page.waitForURL(
        /\/central\/empresas\/[0-9a-f-]{36}(?:\/?|\?.*)$/i,
        { timeout: 40_000 },
      );
      const profileId = page
        .url()
        .match(/\/central\/empresas\/([0-9a-f-]{36})(?:\/|\?|$)/i)?.[1];
      expect(profileId).toBeTruthy();

      await page.goto(businessManagementRoutes.edit(profileId!), {
        waitUntil: "domcontentloaded",
      });
      await expect(
        page.getByRole("heading", { name: "Editar empresa", exact: true }),
      ).toBeVisible({ timeout: 30_000 });

      await page.locator("#name").fill(renamedName);
      await expect(
        page.getByRole("heading", {
          name: "Identidade da empresa",
          exact: true,
        }),
      ).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Próximo" }).click();

      await expect(
        page.getByRole("heading", {
          name: "Contato e localização",
          exact: true,
        }),
      ).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Próximo" }).click();

      await expect(
        page.getByRole("heading", {
          name: "Apresentação e detalhes",
          exact: true,
        }),
      ).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Salvar alterações" }).click();
      await page.waitForURL(
        (url) => url.pathname === businessManagementRoutes.dados(profileId!),
        { timeout: 40_000 },
      );

      await page.goto("/central/empresas", { waitUntil: "domcontentloaded" });
      await expect(businessHeading(page, renamedName)).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        page.getByRole("button", { name: "Gerenciar empresa" }),
      ).toHaveCount(1);

      await page.getByRole("button", { name: "Gerenciar empresa" }).click();
      await expect(page).toHaveURL(
        new RegExp(`/central/empresas/${profileId}(?:/|\\?|$)`),
        { timeout: 30_000 },
      );
      await expect(
        page.getByText(renamedName, { exact: true }).first(),
      ).toBeVisible({ timeout: 30_000 });

      await page.goto("/central/empresas", { waitUntil: "domcontentloaded" });
      await expect(businessHeading(page, renamedName)).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        page.getByRole("button", { name: "Ver página pública" }),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "Ver página pública" }).click();
      await expect(page).toHaveURL(/\/empresas\//, { timeout: 30_000 });
      await expect(
        page.getByRole("heading", { name: renamedName }).first(),
      ).toBeVisible({ timeout: 30_000 });
    } finally {
      await cleanupBusinessFixtures(client);
    }

    await page.goto("/central/empresas", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "Seu negócio começa aqui", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
  });
});
