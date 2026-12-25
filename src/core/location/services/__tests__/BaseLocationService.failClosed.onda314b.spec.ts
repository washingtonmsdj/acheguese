import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ active: null as unknown }));

vi.mock('@/core/location/stores/LocationContextStore', () => ({
  locationContextStore: {
    getActiveLocation: () => store.active,
    subscribe: () => () => undefined,
  },
}));
vi.mock('@/core/location/services/LocationService', () => ({
  LocationService: class {},
}));
vi.mock('@/core/location/repositories/createLocationRepository', () => ({
  createLocationRepository: () => ({}),
}));

import { BaseLocationService } from '../BaseLocationService';
import { LocationStatus, LocationType } from '../../types/index';
import type { Location } from '../../types/index';

class TestLocationService extends BaseLocationService {
  getDefaultBehavior() {
    return { allowListing: false, showMessage: 'sem território', filterScope: 'none' as const };
  }
}

function location(overrides: Partial<Location> = {}): Location {
  return {
    id: 'loc-1',
    parent_id: null,
    type: LocationType.CITY,
    slug: 'salvador',
    name: 'Salvador',
    full_name: 'Salvador, BA',
    geographic_path: '/br/ba/salvador',
    status: LocationStatus.ACTIVE,
    metadata: {},
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

describe('BaseLocationService fail-closed (onda 314B)', () => {
  const service = new TestLocationService();

  beforeEach(() => {
    store.active = null;
  });

  it('sem localização ativa: escopo none e filtro none explícito', () => {
    expect(service.getFilterScope()).toBe('none');
    expect(service.getTerritoryFilter()).toEqual({ scope: 'none' });
    expect(service.getActiveLocationId()).toBeNull();
  });

  it('cidade e distrito mantêm escopo próprio', () => {
    store.active = location({ type: LocationType.CITY });
    expect(service.getFilterScope()).toBe('city');
    store.active = location({ type: LocationType.DISTRICT });
    expect(service.getFilterScope()).toBe('district');
    store.active = location({ type: LocationType.NEIGHBORHOOD });
    expect(service.getFilterScope()).toBe('district');
  });

  it('estado/país/tipo desconhecido nunca viram escopo de cidade', () => {
    for (const type of [LocationType.STATE, LocationType.COUNTRY, 'galaxy' as LocationType]) {
      store.active = location({ type });
      expect(service.getFilterScope()).toBe('none');
      expect(service.isCity()).toBe(false);
      expect(service.isDistrict()).toBe(false);
    }
  });

  it('id válido é trimado no filtro e no id operacional', async () => {
    store.active = location({ id: '  loc-1  ' });
    expect(service.getTerritoryFilter()).toEqual({ scope: 'location', location_id: 'loc-1' });
    expect(service.getActiveLocationId()).toBe('loc-1');
    await expect(service.getOperationalLocationId()).resolves.toBe('loc-1');
  });

  it('id vazio/espaços/não-string lança em vez de emitir filtro malformado ou sem filtro', () => {
    for (const id of ['', '   ', null, 42, undefined]) {
      store.active = location({ id: id as unknown as string });
      expect(() => service.getTerritoryFilter()).toThrow(/Filtro territorial inválido/);
      expect(service.getActiveLocationId()).toBeNull();
    }
  });

  it('nome só com espaços não é apresentado como território nomeado', () => {
    store.active = location({ name: '   ' });
    expect(service.getActiveLocationName()).toBeNull();
    store.active = location({ name: '  Salvador  ' });
    expect(service.getActiveLocationName()).toBe('Salvador');
  });
});
