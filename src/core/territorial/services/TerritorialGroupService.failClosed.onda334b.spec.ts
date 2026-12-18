import { describe, expect, it, vi } from 'vitest';

vi.mock('@/core/territorial/repositories/createTerritorialGroupRepository', () => ({
  createTerritorialGroupRepository: () => ({}),
}));
vi.mock('@/core/location/repositories/createLocationRepository', () => ({
  createLocationRepository: () => ({}),
}));

import { TerritorialGroupService } from './TerritorialGroupService';

const city = {
  id: 'city-1', parent_id: 'state-1', type: 'city', slug: 'salvador',
  name: 'Salvador', full_name: 'Salvador', geographic_path: '/br/ba/salvador',
  status: 'active', metadata: {}, created_at: '', updated_at: '',
};
const member = (over: Record<string, unknown> = {}) => ({
  id: 'district-1', parent_id: 'city-1', type: 'district', slug: 'pituba',
  name: 'Pituba', full_name: 'Pituba', geographic_path: '/br/ba/salvador/pituba',
  status: 'active', metadata: {}, created_at: '', updated_at: '', ...over,
});
const group = (over: Record<string, unknown> = {}) => ({
  id: 'group-1', slug: 'orla', name: 'Orla', description: null,
  anchor_city_id: 'city-1', status: 'active', metadata: {},
  created_at: '', updated_at: '', ...over,
});

function makeService(repoOver: Record<string, unknown> = {}, locOver: Record<string, unknown> = {}) {
  const repo = {
    findById: vi.fn(async () => group()),
    findBySlugAndCity: vi.fn(async () => null),
    findWithMembers: vi.fn(async () => ({ ...group(), members: [member()] })),
    listMembers: vi.fn(async () => [member()]),
    hasMember: vi.fn(async () => true),
    findGroupsContainingLocation: vi.fn(async () => [group()]),
    listAll: vi.fn(async () => [{ ...group(), members: [member()] }]),
    listAllForAdmin: vi.fn(async () => []),
    create: vi.fn(async (data: Record<string, unknown>) => group({ ...data, id: 'group-new' })),
    update: vi.fn(async (_id: string, data: Record<string, unknown>) => group(data)),
    addMembers: vi.fn(async () => undefined),
    removeMembers: vi.fn(async () => undefined),
    replaceMembers: vi.fn(async () => undefined),
    ...repoOver,
  };
  const locRepo = {
    findById: vi.fn(async (id: string) => (id === 'city-1' ? city : member({ id }))),
    ...locOver,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { service: new TerritorialGroupService(repo as any, locRepo as any), repo, locRepo };
}

describe('TerritorialGroupService fail-closed (onda 334B)', () => {
  it('caminho válido: leituras e inventário ativo provados', async () => {
    const { service } = makeService();
    await expect(service.getGroupById('group-1')).resolves.toMatchObject({ slug: 'orla' });
    await expect(service.listActiveMembers('group-1')).resolves.toHaveLength(1);
    await expect(service.resolveGroupToLocationIds('group-1')).resolves.toEqual(['district-1']);
    await expect(service.listAllGroups()).resolves.toHaveLength(1);
    await expect(service.isGroupActive('group-1')).resolves.toBe(true);
  });

  it('ausência comprovada é null; id em branco/sentinela nem consulta', async () => {
    const { service, repo } = makeService({ findById: vi.fn(async () => null) });
    await expect(service.getGroupById('group-x')).resolves.toBeNull();
    await expect(service.getGroupById('  ')).rejects.toThrow();
    await expect(service.getGroupById('undefined')).rejects.toThrow();
    await expect(service.getGroupBySlugAndCity('../admin', 'city-1')).rejects.toThrow();
    expect(repo.findById).toHaveBeenCalledTimes(1);
  });

  it('grupo de outra identidade/status desconhecido não é afirmado', async () => {
    const other = makeService({ findById: vi.fn(async () => group({ id: 'group-2' })) });
    await expect(other.service.getGroupById('group-1')).rejects.toThrow(/identity mismatch/);
    await expect(other.service.isGroupActive('group-1')).rejects.toThrow();

    const paused = makeService({ findById: vi.fn(async () => group({ status: 'paused' })) });
    await expect(paused.service.getGroupById('group-1')).rejects.toThrow(/unknown status/);

    const wrongCity = makeService({
      findBySlugAndCity: vi.fn(async () => group({ anchor_city_id: 'city-2' })),
    });
    await expect(wrongCity.service.getGroupBySlugAndCity('orla', 'city-1')).rejects.toThrow(/anchor/);
  });

  it('membro malformado, duplicado, cidade ou de outra cidade é erro — não filtro', async () => {
    for (const members of [
      [member(), member()],
      [member({ type: 'city' })],
      [member({ parent_id: 'city-2' })],
      [member({ status: 'paused' })],
      [member({ name: '  ' })],
      [null],
      'nao-array',
    ]) {
      const { service } = makeService({ listMembers: vi.fn(async () => members) });
      await expect(service.listActiveMembers('group-1')).rejects.toThrow();
    }
    const missing = makeService({ findById: vi.fn(async () => null) });
    await expect(missing.service.listActiveMembers('group-1')).rejects.toThrow(/not found/);
  });

  it('inventário público com grupo inativo ou duplicado é erro', async () => {
    const inactive = makeService({
      listAll: vi.fn(async () => [{ ...group({ status: 'inactive' }), members: [member()] }]),
    });
    await expect(inactive.service.listAllGroups()).rejects.toThrow(/status mismatch/);

    const dup = makeService({
      listAll: vi.fn(async () => [
        { ...group(), members: [member()] },
        { ...group({ id: 'group-2' }), members: [member()] },
      ]),
    });
    await expect(dup.service.listAllGroups()).rejects.toThrow(/duplicate slug/);
  });

  it('ativar exige membro ativo provado, não só membro inativo', async () => {
    const { service, repo } = makeService({
      findById: vi.fn(async () => group({ status: 'inactive' })),
      listMembers: vi.fn(async () => [member({ status: 'inactive' })]),
    });
    await expect(service.activateGroup('group-1')).rejects.toThrow(/no active members/);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('escrita: cidade âncora inativa/de outra identidade e membro inválido não criam', async () => {
    const inactiveCity = makeService({}, {
      findById: vi.fn(async () => ({ ...city, status: 'inactive' })),
    });
    await expect(
      inactiveCity.service.createGroup({ slug: 'orla', name: 'Orla', anchor_city_id: 'city-1' }),
    ).rejects.toThrow(/not active/);
    expect(inactiveCity.repo.create).not.toHaveBeenCalled();

    const badMember = makeService({}, {
      findById: vi.fn(async (id: string) =>
        id === 'city-1' ? city : member({ id: 'district-9' }),
      ),
    });
    await expect(
      badMember.service.createGroup({
        slug: 'orla', name: 'Orla', anchor_city_id: 'city-1',
        member_location_ids: ['district-1'],
      }),
    ).rejects.toThrow(/identity mismatch/);
    expect(badMember.repo.create).not.toHaveBeenCalled();
  });

  it('escrita: ids duplicados/em branco e status desconhecido são recusados sem chamar repo', async () => {
    const { service, repo } = makeService();
    await expect(service.addMembers('group-1', ['district-1', 'district-1'])).rejects.toThrow(/duplicate/);
    await expect(service.replaceMembers('group-1', 'district-1' as never)).rejects.toThrow();
    await expect(service.updateGroup('group-1', { status: 'paused' as never })).rejects.toThrow(/Unknown/);
    expect(repo.addMembers).not.toHaveBeenCalled();
    expect(repo.replaceMembers).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('remover o último membro ativo de grupo ativo é recusado', async () => {
    const { service, repo } = makeService();
    await expect(service.removeMembers('group-1', ['district-1'])).rejects.toThrow(/all active/);
    expect(repo.removeMembers).not.toHaveBeenCalled();
  });
});
