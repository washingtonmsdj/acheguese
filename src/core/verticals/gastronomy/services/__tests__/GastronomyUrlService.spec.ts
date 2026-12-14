import { describe, expect, it } from 'vitest';

import { GastronomyUrlService } from '@/core/verticals/gastronomy/services/GastronomyUrlService';

describe('GastronomyUrlService', () => {
  it('centraliza home, listagem territorial e detalhe publico transacional', () => {
    expect(GastronomyUrlService.getHomeUrl()).toBe('/gastronomia');
    expect(GastronomyUrlService.getTerritoryUrl('/br/ba/salvador/pituba')).toBe(
      '/ba/salvador/pituba/gastronomia',
    );
    expect(
      GastronomyUrlService.getPublicDetailUrlFromTerritory(
        '/br/ba/salvador/rio-vermelho',
        'cafe-central',
      ),
    ).toBe('/ba/salvador/rio-vermelho/gastronomia/cafe-central');
  });

  it('usa a URL publica de empresa como detalhe canonico de restaurante', () => {
    expect(
      GastronomyUrlService.getCanonicalUrl({
        id: 'biz-1',
        slug: 'cafe-central',
        geographic_path: '/br/ba/salvador/rio-vermelho',
      }),
    ).toBe('/ba/salvador/rio-vermelho/empresas/cafe-central');

    // Linha legada com community_alias (fora do BusinessUrlContext atual):
    // o territorio canonico vem do geographic_path, nunca do alias.
    const legacyRow = {
      id: 'biz-1',
      slug: 'cafe-central',
      geographic_path: '/br/ba/salvador/rio-vermelho',
      community_alias: 'rio-vermelho',
    };
    expect(GastronomyUrlService.getCanonicalUrl(legacyRow)).toBe(
      '/ba/salvador/rio-vermelho/empresas/cafe-central',
    );
  });

  it('rejeita slugs com separadores para evitar path injection', () => {
    expect(() =>
      GastronomyUrlService.getPublicDetailUrlFromTerritory(
        '/br/ba/salvador/pituba',
        'cafe/extra',
      ),
    ).toThrow('unico segmento');
  });
});
