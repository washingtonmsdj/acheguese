import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { LocationService } from './LocationService';
import type { ILocationRepository } from '../repositories/ILocationRepository';
import { LocationType, LocationStatus, type Location } from '../types';

type MockedRepository = { [K in keyof ILocationRepository]: Mock };

const state: Location = {
  id: 'loc-123', parent_id: null, type: LocationType.STATE, slug: 'bahia',
  name: 'Bahia', full_name: 'Bahia', geographic_path: '/br/bahia',
  status: LocationStatus.ACTIVE, metadata: {},
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
};
const city: Location = {
  ...state, id: 'loc-456', parent_id: 'loc-123', type: LocationType.CITY,
  slug: 'salvador', name: 'Salvador', full_name: 'Salvador, Bahia',
  geographic_path: '/br/bahia/salvador',
};

describe('LocationService fail-closed (onda 325B)', () => {
  let repo: MockedRepository;
  let service: LocationService;
  beforeEach(() => {
    repo = {
      findById: vi.fn(), findByPath: vi.fn(), findBySlugWithinParent: vi.fn(),
      findAncestors: vi.fn(), findDescendants: vi.fn(), findChildren: vi.fn(),
      findAll: vi.fn(),
    } as MockedRepository;
    service = new LocationService(repo as unknown as ILocationRepository);
  });

  it('id em branco nunca consulta; id com espaços é trimado', async () => {
    await expect(service.getLocationById({ id: '   ' })).rejects.toThrow();
    expect(repo.findById).not.toHaveBeenCalled();
    repo.findById.mockResolvedValue(state);
    await service.getLocationById({ id: '  loc-123  ' });
    expect(repo.findById).toHaveBeenCalledWith('loc-123');
  });

  it('território devolvido com outra identidade não é o pedido', async () => {
    repo.findById.mockResolvedValue(city);
    await expect(service.getLocationById({ id: 'loc-123' })).rejects.toThrow();
    repo.findByPath.mockResolvedValue(city);
    await expect(service.getLocationByPath({ path: '/br/bahia' })).rejects.toThrow();
    repo.findById.mockResolvedValue(state);
    repo.findBySlugWithinParent.mockResolvedValue({ ...city, parent_id: 'outro' });
    await expect(
      service.getLocationBySlugWithinParent({ slug: 'salvador', parent_id: 'loc-123' }),
    ).rejects.toThrow();
  });

  it('path/slug malformados são erro explícito, sem consulta', async () => {
    for (const path of ['/', '//br', '/br/', '/BR/bahia', '/br/../bahia', 42]) {
      await expect(
        service.getLocationByPath({ path: path as unknown as string }),
      ).rejects.toThrow();
    }
    expect(repo.findByPath).not.toHaveBeenCalled();
    await expect(
      service.getLocationBySlugWithinParent({ slug: 'Salvador!', parent_id: 'loc-123' }),
    ).rejects.toThrow();
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it('paginação/profundidade inventadas são erro, nunca default silencioso', async () => {
    repo.findById.mockResolvedValue(state);
    for (const bad of [{ page: 0 }, { page: -1 }, { page: 1.5 }, { page_size: -5 }, { page_size: Number.NaN }]) {
      await expect(service.getChildren({ location_id: 'loc-123', ...bad })).rejects.toThrow();
    }
    for (const max_depth of [0, -1, 2.5, Number.POSITIVE_INFINITY]) {
      await expect(
        service.getDescendants({ location_id: 'loc-123', max_depth }),
      ).rejects.toThrow();
    }
    expect(repo.findChildren).not.toHaveBeenCalled();
    expect(repo.findDescendants).not.toHaveBeenCalled();
  });

  it('payload de lista malformado é erro, nunca vazio/has_more falso', async () => {
    repo.findById.mockResolvedValue(state);
    repo.findChildren.mockResolvedValue({ locations: null, total_count: 0 });
    await expect(service.getChildren({ location_id: 'loc-123' })).rejects.toThrow();
    repo.findChildren.mockResolvedValue({ locations: [city], total_count: Number.NaN });
    await expect(service.getChildren({ location_id: 'loc-123' })).rejects.toThrow();
    repo.findChildren.mockResolvedValue({ locations: [{ ...city, parent_id: 'outro' }], total_count: 1 });
    await expect(service.getChildren({ location_id: 'loc-123' })).rejects.toThrow();
    repo.findAncestors.mockResolvedValue('nope');
    await expect(service.getAncestors({ location_id: 'loc-123' })).rejects.toThrow();
  });

  it('validateLocation nunca valida outro território nem requisito desconhecido', async () => {
    repo.findById.mockResolvedValue(city);
    const wrong = await service.validateLocation({ location_id: 'loc-123' });
    expect(wrong.is_valid).toBe(false);
    expect(wrong.location).toBeNull();
    repo.findById.mockResolvedValue(state);
    const badReq = await service.validateLocation({
      location_id: 'loc-123',
      required_status: 'deleted' as unknown as LocationStatus,
    });
    expect(badReq.is_valid).toBe(false);
  });

  it('árvore truncada ou cíclica é erro, nunca total_nodes falso', async () => {
    repo.findById.mockResolvedValue(state);
    repo.findChildren
      .mockResolvedValueOnce({ locations: [city], total_count: 5000 })
      .mockResolvedValue({ locations: [], total_count: 0 });
    await expect(service.getLocationTree({ id: 'loc-123' })).rejects.toThrow();
    let calls = 0;
    repo.findChildren.mockReset().mockImplementation(async () => {
      calls += 1;
      if (calls > 6) return { locations: [], total_count: 0 };
      return calls === 1
        ? { locations: [city], total_count: 1 }
        : { locations: [{ ...state, parent_id: 'loc-456' }], total_count: 1 };
    });
    await expect(service.getLocationTree({ id: 'loc-123' })).rejects.toThrow();
  });

  it('caminho válido segue íntegro', async () => {
    repo.findById.mockResolvedValue(state);
    repo.findChildren.mockResolvedValue({ locations: [city], total_count: 1 });
    const result = await service.getChildren({ location_id: 'loc-123', page: 1, page_size: 10 });
    expect(result.children).toEqual([city]);
    expect(result.has_more).toBe(false);
  });
});
