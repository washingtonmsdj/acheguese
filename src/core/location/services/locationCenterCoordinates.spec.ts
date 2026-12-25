import { describe, expect, it, vi } from 'vitest';

const insert = vi.fn(async () => ({ data: null, error: null }));
const from = vi.fn(() => ({ insert }));
const findById = vi.fn(async () => null);

vi.mock('@/integrations/supabase', () => ({
  supabase: { from: (...args: unknown[]) => from(...(args as [])) },
}));
vi.mock('../repositories/createLocationRepository', () => ({
  createLocationRepository: () => ({ findById }),
}));

import {
  assertValidCenterCoordinates,
  parseCenterCoordinatePair,
} from './locationCenterCoordinates';
import { LocationAdminService } from './LocationAdminService';
import { LocationType } from '../types';

describe('parseCenterCoordinatePair (admin território, onda 284A)', () => {
  it('pt-BR com vírgula não trunca: -12,9714 é -12.9714, não -12', () => {
    expect(parseCenterCoordinatePair('-12,9714', '-38,5124')).toEqual({
      kind: 'valid',
      latitude: -12.9714,
      longitude: -38.5124,
    });
  });

  it('ponto decimal e espaços continuam válidos', () => {
    expect(parseCenterCoordinatePair(' -12.9714 ', '-38.5124')).toEqual({
      kind: 'valid',
      latitude: -12.9714,
      longitude: -38.5124,
    });
  });

  it('ambos vazios é empty (sem coordenadas), não zero', () => {
    expect(parseCenterCoordinatePair('', '  ')).toEqual({ kind: 'empty' });
  });

  it('par parcial é inválido, não ignorado em silêncio', () => {
    expect(parseCenterCoordinatePair('-12,97', '').kind).toBe('invalid');
    expect(parseCenterCoordinatePair('', '-38,51').kind).toBe('invalid');
  });

  it.each([
    ['abc', '-38,51'],
    ['-12,97abc', '-38,51'],
    ['1.234,5', '-38,51'],
    ['-91', '-38,51'],
    ['-12,97', '181'],
    ['NaN', '-38,51'],
    ['-,5', '-38,51'],
  ])('rejeita %s / %s', (latitude, longitude) => {
    expect(parseCenterCoordinatePair(latitude, longitude).kind).toBe('invalid');
  });
});

describe('assertValidCenterCoordinates', () => {
  it('sem coordenadas e par válido passam', () => {
    expect(() => assertValidCenterCoordinates({})).not.toThrow();
    expect(() =>
      assertValidCenterCoordinates({
        center_latitude: -12.9714,
        center_longitude: -38.5124,
      }),
    ).not.toThrow();
  });

  it.each([
    { center_latitude: -12.97 },
    { center_longitude: -38.51 },
    { center_latitude: Number.NaN, center_longitude: -38.51 },
    { center_latitude: -12, center_longitude: 999 },
    { center_latitude: '-12.97', center_longitude: -38.51 },
  ])('rejeita %o', (metadata) => {
    expect(() => assertValidCenterCoordinates(metadata)).toThrow();
  });
});

describe('LocationAdminService — guarda de coordenadas na escrita', () => {
  const baseInput = {
    parent_id: null,
    type: LocationType.NEIGHBORHOOD,
    slug: 'pituba',
    name: 'Pituba',
    full_name: 'Pituba, Salvador, Bahia',
    geographic_path: '/br/bahia/salvador/pituba',
  };

  it('create com coordenada fora de faixa não chega ao insert', async () => {
    insert.mockClear();
    await expect(
      LocationAdminService.createLocation({
        ...baseInput,
        metadata: { center_latitude: -1297, center_longitude: -38.51 },
      }),
    ).rejects.toThrow(/Latitude inválida/);
    expect(insert).not.toHaveBeenCalled();
  });

  it('create com par válido grava os valores exatos', async () => {
    insert.mockClear();
    await LocationAdminService.createLocation({
      ...baseInput,
      metadata: { center_latitude: -12.9714, center_longitude: -38.5124 },
    });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { center_latitude: -12.9714, center_longitude: -38.5124 },
      }),
    );
  });

  it('update com par parcial rejeita antes de ler/gravar', async () => {
    findById.mockClear();
    await expect(
      LocationAdminService.updateLocation('loc-1', {
        metadata: { center_latitude: -12.97 },
      }),
    ).rejects.toThrow(/incompletas/);
    expect(findById).not.toHaveBeenCalled();
  });
});
