import { describe, expect, it } from 'vitest';
import {
  buildLocationHierarchy,
  computeLocationStats,
  filterLocationHierarchy,
  hasCenterCoordinates,
  resolveLocationsListState,
  type AdminLocationListItem,
  type AdminLocationNode,
} from './locationsAdminListState';

function loc(
  partial: Partial<AdminLocationListItem> & { id: string },
): AdminLocationListItem {
  return {
    parent_id: null,
    type: 'neighborhood',
    slug: partial.id,
    name: partial.id,
    full_name: partial.id,
    geographic_path: `/${partial.id}`,
    metadata: {},
    ...partial,
  };
}

function flattenIds<T extends AdminLocationListItem>(
  nodes: AdminLocationNode<T>[],
): string[] {
  return nodes.flatMap((node) => [node.item.id, ...flattenIds(node.children)]);
}

describe('buildLocationHierarchy (admin locations, onda 285A)', () => {
  it('órfão (pai ausente da lista) vira raiz sinalizada, não some', () => {
    const hierarchy = buildLocationHierarchy([
      loc({ id: 'br', type: 'country' }),
      loc({ id: 'pituba', parent_id: 'salvador-ausente' }),
      loc({ id: 'orla', parent_id: 'pituba' }),
    ]);
    expect(flattenIds(hierarchy.roots).sort()).toEqual(['br', 'orla', 'pituba']);
    expect(hierarchy.orphanCount).toBe(1);
    const orphan = hierarchy.roots.find((node) => node.item.id === 'pituba');
    expect(orphan?.orphanParentId).toBe('salvador-ausente');
    expect(orphan?.children.map((child) => child.item.id)).toEqual(['orla']);
  });

  it('ciclo de parent_id não some nem recursa: membros sinalizados, descendente aninhado', () => {
    const hierarchy = buildLocationHierarchy([
      loc({ id: 'a', parent_id: 'b' }),
      loc({ id: 'b', parent_id: 'a' }),
      loc({ id: 'c', parent_id: 'a' }),
    ]);
    expect(flattenIds(hierarchy.roots).sort()).toEqual(['a', 'b', 'c']);
    expect(hierarchy.cycleCount).toBe(2);
    const all = hierarchy.roots.flatMap(function walk(
      node: AdminLocationNode<AdminLocationListItem>,
    ): AdminLocationNode<AdminLocationListItem>[] {
      return [node, ...node.children.flatMap(walk)];
    });
    expect(all.find((node) => node.item.id === 'a')?.inCycle).toBe(true);
    expect(all.find((node) => node.item.id === 'b')?.inCycle).toBe(true);
    expect(all.find((node) => node.item.id === 'c')?.inCycle).toBe(false);
  });

  it('auto-pai é sinalizado como ciclo e continua visível', () => {
    const hierarchy = buildLocationHierarchy([loc({ id: 'x', parent_id: 'x' })]);
    expect(flattenIds(hierarchy.roots)).toEqual(['x']);
    expect(hierarchy.cycleCount).toBe(1);
    expect(hierarchy.roots[0].inCycle).toBe(true);
  });

  it('duplicado por id é contado e sinalizado, sem duplicar na árvore', () => {
    const hierarchy = buildLocationHierarchy([
      loc({ id: 'br', type: 'country' }),
      loc({ id: 'br', type: 'country', name: 'Brasil duplicado' }),
    ]);
    expect(hierarchy.total).toBe(1);
    expect(hierarchy.duplicateCount).toBe(1);
    expect(flattenIds(hierarchy.roots)).toEqual(['br']);
  });
});

describe('computeLocationStats', () => {
  it('conta em qualquer profundidade (sem truncar nos netos)', () => {
    const flat = [
      loc({ id: 'br', type: 'country' }),
      loc({ id: 'ba', type: 'state', parent_id: 'br' }),
      loc({ id: 'ssa', type: 'city', parent_id: 'ba' }),
      loc({
        id: 'pituba',
        parent_id: 'ssa',
        metadata: { center_latitude: -12.97, center_longitude: -38.51 },
      }),
      loc({
        id: 'orla',
        type: 'district',
        parent_id: 'pituba',
        metadata: {
          center_latitude: 0,
          center_longitude: 0,
          coordinates_needs_refinement: true,
        },
      }),
    ];
    expect(computeLocationStats(flat)).toEqual({
      total: 5,
      withCoordinates: 2,
      needsRefinement: 1,
      neighborhoods: 2,
    });
  });

  it('coordenada parcial ou não-finita não conta como com coordenadas', () => {
    expect(hasCenterCoordinates(loc({ id: 'a', metadata: { center_latitude: -12 } }))).toBe(false);
    expect(
      hasCenterCoordinates(
        loc({ id: 'b', metadata: { center_latitude: Number.NaN, center_longitude: -38 } }),
      ),
    ).toBe(false);
    expect(
      hasCenterCoordinates(loc({ id: 'c', metadata: { center_latitude: 0, center_longitude: 0 } })),
    ).toBe(true);
  });
});

describe('filterLocationHierarchy', () => {
  const flat = [
    loc({ id: 'br', type: 'country', name: 'Brasil' }),
    loc({ id: 'ssa', type: 'city', name: 'Salvador', parent_id: 'br' }),
    loc({ id: 'pituba', name: 'Pituba', parent_id: 'ssa', full_name: 'Pituba, Salvador' }),
    loc({ id: 'centro', name: 'Centro', parent_id: 'ssa', full_name: 'Centro, Salvador' }),
  ];

  it('filtro sinaliza X de Y e mantém ancestrais só como contexto', () => {
    const result = filterLocationHierarchy(flat, 'pituba');
    expect(result.isFiltering).toBe(true);
    expect(result.matchCount).toBe(1);
    expect(result.totalCount).toBe(4);
    expect(flattenIds(result.hierarchy.roots)).toEqual(['br', 'ssa', 'pituba']);
    const pituba = result.hierarchy.roots[0].children[0].children[0];
    expect(pituba.isMatch).toBe(true);
    expect(result.hierarchy.roots[0].isMatch).toBe(false);
  });

  it('busca ignora acento e caixa', () => {
    const result = filterLocationHierarchy(
      [loc({ id: 'sao', name: 'São Cristóvão' })],
      'sao cristovao',
    );
    expect(result.matchCount).toBe(1);
  });

  it('sem filtro, matchCount é o total carregado', () => {
    const result = filterLocationHierarchy(flat, '  ');
    expect(result.isFiltering).toBe(false);
    expect(result.matchCount).toBe(4);
    expect(result.totalCount).toBe(4);
  });

  it('filtro sem resultado é 0 de Y, não lista vazia disfarçada', () => {
    const result = filterLocationHierarchy(flat, 'inexistente');
    expect(result.matchCount).toBe(0);
    expect(result.totalCount).toBe(4);
    expect(result.hierarchy.roots).toEqual([]);
  });
});

describe('resolveLocationsListState', () => {
  it('erro sem dados é erro, não vazio', () => {
    expect(
      resolveLocationsListState({ loading: false, hasLoadError: true, totalLoaded: 0 }),
    ).toEqual({ kind: 'error' });
    expect(
      resolveLocationsListState({ loading: false, hasLoadError: false, totalLoaded: 0 }),
    ).toEqual({ kind: 'empty' });
  });

  it('erro ao recarregar mantém dados sinalizados como desatualizados', () => {
    expect(
      resolveLocationsListState({ loading: false, hasLoadError: true, totalLoaded: 10 }),
    ).toEqual({ kind: 'ready', stale: true });
    expect(
      resolveLocationsListState({ loading: true, hasLoadError: false, totalLoaded: 0 }),
    ).toEqual({ kind: 'loading' });
  });
});
