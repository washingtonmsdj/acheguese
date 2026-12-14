import { expect, test } from '@playwright/test';
import { expectNotFoundPublicRoute } from './support/publicRouteAssertions';
import { installTerritoryHomeFixtures } from './support/territoryHomeFixtures';

test.describe('public launch scope', () => {
  test.setTimeout(180_000);

  // CI aponta o Supabase para ci-fixtures.invalid: sem interceptacao as
  // areas novas e a busca dependeriam de rede morta. A fixture responde
  // auth/rest/storage localmente, como no spec da home territorial.
  test.beforeEach(async ({ page }) => {
    await installTerritoryHomeFixtures(page);
  });

  test('portal areas are live at their official root paths', async ({ page }) => {
    for (const [path, heading] of [
      ['/servicos', 'Serviços do bairro'],
      ['/comercio', 'Comércio local'],
      ['/gastronomia', 'Sabores daqui'],
      ['/agenda', 'Agenda do bairro'],
      ['/cultura', 'Cultura e história'],
      ['/populacao', 'Quem vive aqui'],
      ['/oportunidades', 'Oportunidades'],
    ] as const) {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { name: heading, exact: true }),
      ).toBeVisible({ timeout: 30_000 });
    }
  });

  test('global routes of modules the portal does not serve fall through to the canonical 404', async ({ page }) => {
    for (const path of [
      '/classificados',
      '/recomendacoes',
      '/vagas',
      '/eventos',
      '/educacao',
      '/comunicacao',
      '/cupons',
      '/analytics',
      '/mobilidade',
      '/ranking',
      '/alertas',
      '/problemas',
      '/achados-perdidos',
    ]) {
      await expectNotFoundPublicRoute(page, path);
    }
  });

  test('Search mirrors the launch scope: portal domains in, paused domains out', async ({ page }) => {
    await page.goto('/busca');
    await expect(page.getByRole('heading', { name: 'Busca', exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Serviços', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Classificados', { exact: true })).toHaveCount(0);

    await page.goto('/buscar');
    await expect(page.getByRole('heading', { name: 'Procurar no bairro' })).toBeVisible({ timeout: 30_000 });
  });

  test('territorial post-MVP routes fall through before loading domain data', async ({ page }) => {
    for (const path of [
      '/ba/salvador/gastronomia',
      '/ba/salvador/servicos',
      '/ba/salvador/classificados',
      '/ba/salvador/vagas',
      '/ba/salvador/pontos-turisticos',
      '/ba/salvador/educacao',
      '/ba/salvador/comunicacao',
      '/ba/salvador/comunidade',
    ]) {
      await expectNotFoundPublicRoute(page, path);
    }
  });
  test('retired module-first and Community-container URLs do not receive compatibility routing', async ({ page }) => {
    for (const path of [
      '/gastronomia/ba/salvador',
      '/servicos/ba/salvador',
      '/classificados/ba/salvador',
      '/vagas/ba/salvador',
      '/pontos-turisticos/ba/salvador',
      '/educacao/ba/salvador',
      '/comunidade/ba/salvador',
      '/comunidade/ba/salvador/gastronomia',
      '/comunidade/ba/salvador/servicos',
      '/comunidade/ba/salvador/classificados',
      '/comunidade/ba/salvador/eventos',
      '/comunidade/ba/salvador/vagas',
    ]) {
      await expectNotFoundPublicRoute(page, path);
    }
  });

});
