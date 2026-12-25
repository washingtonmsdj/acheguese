import { describe, expect, it } from 'vitest';
import { formatTerritoryLabel } from './useFormattedTerritoryLabel';

const district = { id: 'd1', name: 'Pituba', path: '/ba/salvador/pituba' };
const city = { id: 'c1', name: 'Salvador', path: '/ba/salvador' };
const base = {
  hasHome: true,
  homeDistrict: district,
  homeCity: city,
  fallbackName: 'Salvador',
};

describe('formatTerritoryLabel fail-closed (onda316b)', () => {
  it('modo bairro: UF é o 1º segmento do path público, não a cidade', () => {
    expect(formatTerritoryLabel({ ...base, territoryMode: 'bairro' })).toEqual({
      full: 'Pituba (Salvador/BA)',
      short: 'Pituba',
      subtitle: 'Salvador/BA',
    });
  });

  it('modo cidade: UF real, nunca o slug da cidade em maiúsculas', () => {
    expect(formatTerritoryLabel({ ...base, territoryMode: 'cidade' })).toEqual({
      full: 'Salvador/BA',
      short: 'Salvador',
      subtitle: 'BA',
    });
  });

  it('UF inexistente ou path fora da forma pública canônica não vira label', () => {
    const badCity = { ...city, path: '/xx/salvador' };
    expect(
      formatTerritoryLabel({ ...base, territoryMode: 'cidade', homeCity: badCity }),
    ).toEqual({ full: 'Salvador', short: 'Salvador', subtitle: 'Selecione seu local' });
    for (const path of ['/br/ba/salvador', '/ba/salvador/', '/ba/../admin', '/ba/Salvador', 'ba/salvador', '/ba']) {
      expect(
        formatTerritoryLabel({ ...base, territoryMode: 'cidade', homeCity: { ...city, path } }).subtitle,
      ).toBe('Selecione seu local');
    }
  });

  it('bairro de outra cidade/UF não é pareado com a cidade da casa', () => {
    const foreign = { ...district, path: '/ba/feira-de-santana/pituba' };
    expect(
      formatTerritoryLabel({ ...base, territoryMode: 'bairro', homeDistrict: foreign }),
    ).toEqual({ full: 'Salvador/BA', short: 'Salvador', subtitle: 'BA' });
  });

  it('nome em branco/não-string degrada para o nível honesto seguinte', () => {
    expect(
      formatTerritoryLabel({
        ...base,
        territoryMode: 'bairro',
        homeDistrict: { ...district, name: '   ' },
      }).full,
    ).toBe('Salvador/BA');
    expect(
      formatTerritoryLabel({
        ...base,
        territoryMode: 'cidade',
        homeCity: { ...city, name: 42 as unknown as string },
      }).subtitle,
    ).toBe('Selecione seu local');
  });

  it('sem casa ou modo desconhecido sem cidade válida: fallback honesto', () => {
    expect(formatTerritoryLabel({ ...base, territoryMode: 'bairro', hasHome: false })).toEqual({
      full: 'Salvador',
      short: 'Salvador',
      subtitle: 'Selecione seu local',
    });
    expect(
      formatTerritoryLabel({ ...base, territoryMode: 'bairro', homeDistrict: null, homeCity: null }).subtitle,
    ).toBe('Selecione seu local');
  });

  it('trim de nomes e fallback em branco não inventa território', () => {
    expect(
      formatTerritoryLabel({
        ...base,
        territoryMode: 'cidade',
        homeCity: { ...city, name: '  Salvador  ' },
      }).full,
    ).toBe('Salvador/BA');
    expect(
      formatTerritoryLabel({ ...base, territoryMode: null, hasHome: false, fallbackName: '  ' }),
    ).toEqual({ full: 'Selecione seu local', short: 'Selecione seu local', subtitle: 'Selecione seu local' });
  });
});
