import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TerritorialGroupService } from './TerritorialGroupService';
import type { ITerritorialGroupRepository } from '@/core/territorial/repositories/ITerritorialGroupRepository';
import type { ILocationRepository } from '@/core/location/repositories/ILocationRepository';
import type { Location } from '@/core/location/types';
import type { TerritorialGroup } from '@/core/territorial/contracts';

// Onda 291A: escrita de grupo territorial validava membro DEPOIS de gravar.
// createGroup com membro inválido deixava grupo órfão com slug queimado;
// replaceMembers com IDs duplicados só falhava no insert, após o delete
// esvaziar o grupo; ativar aceitava grupo só com membros inativos (vazios
// nas queries); removeMembers esvaziava grupo ativo contornando a
// invariante que o replaceMembers já guardava.

const CITY_ID = 'city-1';
const GROUP_ID = 'group-1';

function location(overrides: Partial<Location> = {}): Location {
  return {
    id: 'district-1',
    parent_id: CITY_ID,
    type: 'neighborhood',
    slug: 'bairro',
    name: 'Bairro',
    full_name: 'Bairro',
    geographic_path: 'bairro',
    status: 'active',
    metadata: {},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  } as Location;
}

function group(overrides: Partial<TerritorialGroup> = {}): TerritorialGroup {
  return {
    id: GROUP_ID,
    slug: 'grupo',
    name: 'Grupo',
    description: null,
    anchor_city_id: CITY_ID,
    status: 'inactive',
    metadata: {},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  } as TerritorialGroup;
}

describe('TerritorialGroupService write integrity (onda 291A)', () => {
  const repository = {
    findById: vi.fn(),
    findBySlugAndCity: vi.fn(),
    findWithMembers: vi.fn(),
    listMembers: vi.fn(),
    hasMember: vi.fn(),
    findGroupsContainingLocation: vi.fn(),
    listAll: vi.fn(),
    listAllForAdmin: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    addMembers: vi.fn(),
    removeMembers: vi.fn(),
    replaceMembers: vi.fn(),
  };
  const locationRepository = { findById: vi.fn() };

  const service = new TerritorialGroupService(
    repository as unknown as ITerritorialGroupRepository,
    locationRepository as unknown as ILocationRepository,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.findBySlugAndCity.mockResolvedValue(null);
    repository.create.mockResolvedValue(group());
    repository.addMembers.mockResolvedValue(undefined);
    repository.removeMembers.mockResolvedValue(undefined);
    repository.replaceMembers.mockResolvedValue(undefined);
    repository.update.mockImplementation(async (_id: string, data: object) =>
      group(data as Partial<TerritorialGroup>),
    );
    locationRepository.findById.mockImplementation(async (id: string) =>
      id === CITY_ID
        ? location({ id: CITY_ID, parent_id: null, type: 'city' as Location['type'] })
        : location({ id }),
    );
  });

  it('createGroup with invalid member writes nothing (no orphan slug)', async () => {
    locationRepository.findById.mockImplementation(async (id: string) =>
      id === CITY_ID
        ? location({ id: CITY_ID, parent_id: null, type: 'city' as Location['type'] })
        : location({ id, status: 'inactive' as Location['status'] }),
    );

    await expect(
      service.createGroup({
        slug: 'grupo',
        name: 'Grupo',
        anchor_city_id: CITY_ID,
        member_location_ids: ['district-1'],
      }),
    ).rejects.toThrow('is not active');

    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.addMembers).not.toHaveBeenCalled();
  });

  it('createGroup deduplicates member ids before insert', async () => {
    await service.createGroup({
      slug: 'grupo',
      name: 'Grupo',
      anchor_city_id: CITY_ID,
      member_location_ids: ['district-1', 'district-1', 'district-2'],
    });

    expect(repository.addMembers).toHaveBeenCalledWith(GROUP_ID, [
      'district-1',
      'district-2',
    ]);
  });

  it('replaceMembers deduplicates ids so insert cannot fail after delete', async () => {
    repository.findById.mockResolvedValue(group({ status: 'active' }));

    await service.replaceMembers(GROUP_ID, ['district-1', 'district-1']);

    expect(repository.replaceMembers).toHaveBeenCalledWith(GROUP_ID, [
      'district-1',
    ]);
  });

  it('activateGroup rejects a group whose members are all inactive', async () => {
    repository.findById.mockResolvedValue(group());
    repository.listMembers.mockResolvedValue([
      location({ status: 'inactive' as Location['status'] }),
    ]);

    await expect(service.activateGroup(GROUP_ID)).rejects.toThrow(
      'Cannot activate group with no active members',
    );
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('activateGroup accepts a group with one active member', async () => {
    repository.findById.mockResolvedValue(group());
    repository.listMembers.mockResolvedValue([location()]);

    await expect(service.activateGroup(GROUP_ID)).resolves.toMatchObject({
      status: 'active',
    });
  });

  it('removeMembers cannot strip the last active member of an active group', async () => {
    repository.findById.mockResolvedValue(group({ status: 'active' }));
    repository.listMembers.mockResolvedValue([
      location({ id: 'district-1' }),
      location({ id: 'district-2', status: 'inactive' as Location['status'] }),
    ]);

    await expect(service.removeMembers(GROUP_ID, ['district-1'])).rejects.toThrow(
      'Cannot remove all active members from active group',
    );
    expect(repository.removeMembers).not.toHaveBeenCalled();
  });

  it('removeMembers still allows partial removal from an active group', async () => {
    repository.findById.mockResolvedValue(group({ status: 'active' }));
    repository.listMembers.mockResolvedValue([
      location({ id: 'district-1' }),
      location({ id: 'district-2' }),
    ]);

    await service.removeMembers(GROUP_ID, ['district-1', 'district-1']);

    expect(repository.removeMembers).toHaveBeenCalledWith(GROUP_ID, [
      'district-1',
    ]);
  });
});
