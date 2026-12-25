import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke, resolveErrorMessage } = vi.hoisted(() => ({
  invoke: vi.fn(),
  resolveErrorMessage: vi.fn(),
}));

vi.mock('@/integrations/supabase', () => ({
  supabase: { functions: { invoke } },
  resolveSupabaseFunctionErrorMessage: resolveErrorMessage,
}));

vi.mock('@/shared/utils/logger', () => ({
  logger: { error: vi.fn() },
}));

import { fetchTerritoryTree } from './territorial.queries';

const node = (overrides: Record<string, unknown> = {}) => ({
  id: 'loc-1',
  name: 'Salvador',
  slug: 'salvador',
  type: 'city',
  parent_id: 'state-1',
  geographic_path: '/br/ba/salvador',
  status: 'active',
  is_selector_active: true,
  is_landing_enabled: false,
  is_navigable: true,
  ...overrides,
});

const stateNode = node({
  id: 'state-1',
  name: 'Bahia',
  slug: 'ba',
  type: 'state',
  parent_id: null,
  geographic_path: '/br/ba',
});

const groupNode = node({
  id: 'group-1',
  name: 'Grupo',
  slug: 'grupo',
  type: 'group',
  parent_id: null,
  geographic_path: undefined,
  member_count: 1,
});

const validPayload = () => ({
  locations: [stateNode, node()],
  groups: [groupNode],
  groupMembers: { 'group-1': ['loc-1'] },
});

describe('fetchTerritoryTree fail-closed (onda 333B)', () => {
  beforeEach(() => {
    invoke.mockReset();
    resolveErrorMessage.mockReset();
    resolveErrorMessage.mockResolvedValue(null);
  });

  it('accepts a proven tree and normalizes memberships into a Map', async () => {
    invoke.mockResolvedValue({ data: validPayload(), error: null });

    const result = await fetchTerritoryTree();

    expect(result.locations.map((loc) => loc.id)).toEqual(['state-1', 'loc-1']);
    expect(result.groups.map((grp) => grp.id)).toEqual(['group-1']);
    expect(result.groupMembers).toEqual(new Map([['group-1', ['loc-1']]]));
  });

  it('accepts a proven empty tree', async () => {
    invoke.mockResolvedValue({
      data: { locations: [], groups: [], groupMembers: {} },
      error: null,
    });

    const result = await fetchTerritoryTree();

    expect(result.locations).toEqual([]);
    expect(result.groupMembers.size).toBe(0);
  });

  it.each([
    ['node null', { locations: [null], groups: [], groupMembers: {} }],
    ['id em branco', { locations: [node({ id: '  ' })], groups: [], groupMembers: {} }],
    ['id "undefined"', { locations: [node({ id: 'undefined' })], groups: [], groupMembers: {} }],
    ['nome ausente', { locations: [node({ name: undefined })], groups: [], groupMembers: {} }],
    ['tipo desconhecido', { locations: [node({ type: 'planet' })], groups: [], groupMembers: {} }],
    ['flag não-boolean', { locations: [node({ is_selector_active: 'true' })], groups: [], groupMembers: {} }],
    ['status em branco', { locations: [node({ status: ' ' })], groups: [], groupMembers: {} }],
    ['parent_id não-string', { locations: [node({ parent_id: 42 })], groups: [], groupMembers: {} }],
    ['parent_id = próprio id', { locations: [node({ parent_id: 'loc-1' })], groups: [], groupMembers: {} }],
    ['member_count fracionário', { locations: [], groups: [node({ ...groupNode, member_count: 1.5 })], groupMembers: {} }],
    ['metadata array', { locations: [node({ metadata: [] })], groups: [], groupMembers: {} }],
    [
      'id duplicado',
      { locations: [stateNode, node(), node()], groups: [], groupMembers: {} },
    ],
    [
      'groupMembers ausente',
      { locations: [stateNode], groups: [groupNode] },
    ],
    [
      'groupMembers array',
      { locations: [stateNode], groups: [groupNode], groupMembers: [] },
    ],
    [
      'membership com membro não-string (antes filtrado em silêncio)',
      {
        locations: [stateNode, node()],
        groups: [groupNode],
        groupMembers: { 'group-1': ['loc-1', 123] },
      },
    ],
    [
      'membership de grupo inexistente',
      {
        locations: [stateNode, node()],
        groups: [groupNode],
        groupMembers: { 'group-x': ['loc-1'] },
      },
    ],
    [
      'membership para location inexistente',
      {
        locations: [stateNode, node()],
        groups: [groupNode],
        groupMembers: { 'group-1': ['loc-x'] },
      },
    ],
    [
      'membership duplicada',
      {
        locations: [stateNode, node()],
        groups: [groupNode],
        groupMembers: { 'group-1': ['loc-1', 'loc-1'] },
      },
    ],
  ])('rejects malformed payload: %s', async (_label, data) => {
    invoke.mockResolvedValue({ data, error: null });

    await expect(fetchTerritoryTree()).rejects.toThrow(
      'Resposta inválida da edge function territorial-get-tree',
    );
  });
});
