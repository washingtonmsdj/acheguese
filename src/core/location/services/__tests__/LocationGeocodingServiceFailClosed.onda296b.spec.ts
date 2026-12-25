import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ILocationRepository } from '@/core/location/repositories/ILocationRepository';
import { LocationStatus, LocationType, type Location } from '../../types';

type QueryResult = { data: unknown; error: { code?: string; message: string } | null };

const supabaseState = vi.hoisted(() => ({
  aliasesWithValidity: { data: [], error: null } as QueryResult,
  aliasesFallback: { data: [], error: null } as QueryResult,
  groups: { data: [], error: null } as QueryResult,
  boundaryRpc: { data: [], error: null } as QueryResult,
  fallbackCalls: 0,
}));

vi.mock('@/integrations/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: (columns: string) => {
        if (table === 'territorial_group_members') {
          return Promise.resolve(supabaseState.groups);
        }
        if (columns.includes('valid_until')) {
          return { is: () => Promise.resolve(supabaseState.aliasesWithValidity) };
        }
        supabaseState.fallbackCalls += 1;
        return Promise.resolve(supabaseState.aliasesFallback);
      },
    }),
    rpc: () => Promise.resolve(supabaseState.boundaryRpc),
  },
}));

import { LocationGeocodingService } from '../LocationGeocodingService';

function createLocation(
  partial: Partial<Location> & Pick<Location, 'id' | 'name' | 'slug' | 'type' | 'geographic_path'>,
): Location {
  return {
    parent_id: null,
    full_name: partial.name,
    status: LocationStatus.ACTIVE,
    metadata: {},
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

const state = createLocation({
  id: 'state-ba', type: LocationType.STATE, slug: 'ba', name: 'Bahia',
  geographic_path: '/br/ba', metadata: { state_code: 'BA' },
});
const city = createLocation({
  id: 'city-salvador', parent_id: state.id, type: LocationType.CITY,
  slug: 'salvador', name: 'Salvador', geographic_path: '/br/ba/salvador',
});
const district = createLocation({
  id: 'district-pituba', parent_id: city.id, type: LocationType.DISTRICT,
  slug: 'pituba', name: 'Pituba', geographic_path: '/br/ba/salvador/pituba',
});

const repository = {
  findById: async (id: string) => [state, city, district].find((l) => l.id === id) ?? null,
  findAll: async () => [state, city, district],
} as unknown as ILocationRepository;

function createService(neighborhood: string) {
  return new LocationGeocodingService({
    geocoding: {
      geocode: async () => [{
        formattedAddress: `Rua X, ${neighborhood}, Salvador - BA`,
        addressComponents: {
          street: 'Rua X', neighborhood, city: 'Salvador', state: 'BA', country: 'Brasil',
        },
        coordinates: { latitude: -12.981, longitude: -38.455 },
        confidence: 0.9,
        source: 'nominatim',
      }],
      reverseGeocode: async () => null,
      lookupPostalCode: async () => null,
    },
    locationRepository: repository,
  });
}

const request = { query: 'Rua X, Salvador - BA', country: 'BR', limit: 1 };

describe('LocationGeocodingService fail-closed (onda 296B)', () => {
  beforeEach(() => {
    supabaseState.aliasesWithValidity = { data: [], error: null };
    supabaseState.aliasesFallback = { data: [], error: null };
    supabaseState.groups = { data: [], error: null };
    supabaseState.boundaryRpc = { data: [], error: null };
    supabaseState.fallbackCalls = 0;
  });

  it('erro nao-42P17 ao carregar aliases propaga (nao vira indice sem aliases)', async () => {
    supabaseState.aliasesWithValidity = {
      data: null,
      error: { code: '42703', message: 'column location_aliases.valid_until does not exist' },
    };
    supabaseState.aliasesFallback = { data: null, error: { code: '42501', message: 'permission denied' } };
    await expect(createService('Pituba').geocode(request)).rejects.toThrow(/aliases/i);
  });

  it('erro real na query com valid_until nao e mascarado pelo fallback', async () => {
    supabaseState.aliasesWithValidity = { data: null, error: { code: '42501', message: 'permission denied' } };
    supabaseState.aliasesFallback = { data: [], error: null };
    await expect(createService('Pituba').geocode(request)).rejects.toThrow(/aliases/i);
    expect(supabaseState.fallbackCalls).toBe(0);
  });

  it('coluna valid_until ausente usa fallback e reconcilia normalmente', async () => {
    supabaseState.aliasesWithValidity = {
      data: null,
      error: { code: '42703', message: 'column location_aliases.valid_until does not exist' },
    };
    supabaseState.aliasesFallback = { data: [], error: null };
    const [result] = await createService('Pituba').geocode(request);
    expect(result.territory.status).toBe('matched');
    // Seed IBGE invalida o cache e o índice é reconstruído (2ª leitura).
    expect(supabaseState.fallbackCalls).toBe(2);
  });

  it('erro no RPC de boundary propaga (nao vira distrito nao resolvido)', async () => {
    supabaseState.boundaryRpc = { data: null, error: { code: '57014', message: 'statement timeout' } };
    await expect(createService('Bairro Sem Match').geocode(request)).rejects.toThrow(/boundary|distrito/i);
  });

  it('boundary sem match genuino segue partial honesto', async () => {
    supabaseState.boundaryRpc = { data: [], error: null };
    const [result] = await createService('Bairro Sem Match').geocode(request);
    expect(result.territory.status).toBe('partial');
    expect(result.territory.district).toBeNull();
  });
});
