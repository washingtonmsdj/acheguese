import { describe, expect, it, vi } from 'vitest';
import { CoverageService } from './CoverageService';
import { CoverageError } from '../errors/CoverageError';
import { CoverageErrorCode, CoverageStatus, CoverageType } from '../types';
import type { ServiceArea } from '../types';
import type { ICoverageRepository } from '../repositories/ICoverageRepository';
import type { IGeospatialPort } from '../ports/IGeospatialPort';
import type { ILocationRepository } from '@/core/location/repositories/ILocationRepository';
import type { Location } from '@/core/location/types';

const location = (id: string): Location =>
  ({
    id,
    parent_id: null,
    type: 'district',
    slug: id,
    name: `Bairro ${id}`,
    full_name: `Bairro ${id}`,
    geographic_path: `br/ba/salvador/${id}`,
    status: 'active',
    metadata: {},
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }) as Location;

const area = (overrides: Partial<ServiceArea> = {}): ServiceArea => ({
  id: 'cov-1',
  entity_type: 'business',
  entity_id: 'biz-1',
  coverage_type: CoverageType.DISTRICT,
  location_id: 'loc-a',
  radius_km: null,
  is_primary: true,
  status: CoverageStatus.ACTIVE,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

function makeService({
  coverages = [],
  locations = {},
  primary = null,
  isWithinRadius = vi.fn(async () => false),
}: {
  coverages?: ServiceArea[];
  locations?: Record<string, Location | null>;
  primary?: ServiceArea | null;
  isWithinRadius?: IGeospatialPort['isWithinRadius'];
} = {}) {
  const repository = {
    findByEntity: vi.fn(async () => coverages),
    findPrimaryByEntity: vi.fn(async () => primary),
  } as unknown as ICoverageRepository;
  const locationRepository = {
    findById: vi.fn(async (id: string) => locations[id] ?? null),
    findAncestors: vi.fn(async () => []),
  } as unknown as ILocationRepository;
  const geospatialPort = { isWithinRadius } as unknown as IGeospatialPort;
  return new CoverageService(repository, locationRepository, geospatialPort);
}

const doesCover = (service: CoverageService) =>
  service.doesCover({ entity_type: 'business', entity_id: 'biz-1', location_id: 'loc-target' });

describe('CoverageService — indeterminado nunca vira vazio/não-cobre (onda344a)', () => {
  it('getCoverage: location ausente nomeia o erro em vez de descartar a área', async () => {
    const service = makeService({
      coverages: [area(), area({ id: 'cov-2', location_id: 'loc-sumida', is_primary: false })],
      locations: { 'loc-a': location('loc-a') },
    });

    await expect(
      service.getCoverage({ entity_type: 'business', entity_id: 'biz-1' }),
    ).rejects.toMatchObject({ code: CoverageErrorCode.LOCATION_NOT_FOUND });
  });

  it('getCoverage: sem áreas continua vazio honesto (count 0)', async () => {
    const service = makeService({ coverages: [] });
    await expect(
      service.getCoverage({ entity_type: 'business', entity_id: 'biz-1' }),
    ).resolves.toEqual({ coverages: [], count: 0 });
  });

  it('getPrimaryCoverage: primária com location ausente não vira "sem primária"', async () => {
    const service = makeService({ primary: area({ location_id: 'loc-sumida' }), locations: {} });

    await expect(
      service.getPrimaryCoverage({ entity_type: 'business', entity_id: 'biz-1' }),
    ).rejects.toBeInstanceOf(CoverageError);
  });

  it('doesCover: location da cobertura ausente não afirma covers=false', async () => {
    const service = makeService({
      coverages: [area({ location_id: 'loc-sumida' })],
      locations: { 'loc-target': location('loc-target') },
    });

    await expect(doesCover(service)).rejects.toMatchObject({
      code: CoverageErrorCode.LOCATION_NOT_FOUND,
    });
  });

  it('doesCover: erro do cálculo de raio propaga nomeado, não vira covers=false', async () => {
    const service = makeService({
      coverages: [area({ coverage_type: CoverageType.RADIUS, radius_km: 5 })],
      locations: { 'loc-a': location('loc-a'), 'loc-target': location('loc-target') },
      isWithinRadius: vi.fn(async () => {
        throw new Error('geospatial indisponível');
      }),
    });

    await expect(doesCover(service)).rejects.toMatchObject({
      code: CoverageErrorCode.DATABASE_ERROR,
    });
  });

  it('doesCover: raio sem radius_km é indeterminado nomeado, não covers=false', async () => {
    const service = makeService({
      coverages: [area({ coverage_type: CoverageType.RADIUS, radius_km: null })],
      locations: { 'loc-a': location('loc-a'), 'loc-target': location('loc-target') },
    });

    await expect(doesCover(service)).rejects.toMatchObject({
      code: CoverageErrorCode.RADIUS_REQUIRED,
    });
  });

  it('doesCover: coverage_type fora do contrato não vira covers=false', async () => {
    const service = makeService({
      coverages: [area({ coverage_type: 'state' as CoverageType })],
      locations: { 'loc-a': location('loc-a'), 'loc-target': location('loc-target') },
    });

    await expect(doesCover(service)).rejects.toMatchObject({
      code: CoverageErrorCode.INVALID_COVERAGE_TYPE,
    });
  });

  it('doesCover: cobertura provada por outra área vence o indeterminado', async () => {
    const service = makeService({
      coverages: [
        area({ id: 'cov-quebrada', location_id: 'loc-sumida', is_primary: false }),
        area({ id: 'cov-prova', location_id: 'loc-target' }),
      ],
      locations: { 'loc-target': location('loc-target') },
    });

    await expect(doesCover(service)).resolves.toMatchObject({
      covers: true,
      coverage: { id: 'cov-prova' },
    });
  });

  it('doesCover: sem cobertura provada e sem indeterminado segue covers=false honesto', async () => {
    const service = makeService({
      coverages: [area()],
      locations: { 'loc-a': location('loc-a'), 'loc-target': location('loc-target') },
    });

    await expect(doesCover(service)).resolves.toMatchObject({ covers: false, coverage: null });
  });
});
