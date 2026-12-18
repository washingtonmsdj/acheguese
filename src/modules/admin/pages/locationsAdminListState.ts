/**
 * Estado da lista admin de locations (hierarquia, filtro e estatísticas).
 *
 * SSOT puro da LocationsAdminPage. Antes a página montava a hierarquia
 * inline e descartava em silêncio todo location cujo parent_id não estava
 * na lista (órfão some da tela, impossível de editar) e todo nó preso em
 * ciclo de parent_id; as estatísticas só contavam até netos (profundidade
 * maior truncava sem aviso) e o cabeçalho rotulava só as raízes como
 * "cadastrados". Erro de carga também caía numa lista vazia idêntica à de
 * "nenhum location".
 *
 * Aqui: órfãos e nós em ciclo viram raízes sinalizadas (nunca somem),
 * duplicados por id são contados e sinalizados, estatísticas cobrem a
 * lista inteira em qualquer profundidade, o filtro cliente declara
 * quantos casam de quantos carregados e erro é estado próprio.
 */

export interface AdminLocationListItem {
  id: string;
  parent_id: string | null;
  type: string;
  slug: string;
  name: string;
  full_name: string;
  geographic_path: string;
  metadata: {
    center_latitude?: number;
    center_longitude?: number;
    coordinates_needs_refinement?: boolean;
    [key: string]: unknown;
  };
}

export interface AdminLocationNode<T extends AdminLocationListItem> {
  item: T;
  children: AdminLocationNode<T>[];
  /** parent_id aponta para um location que não veio na lista carregada. */
  orphanParentId: string | null;
  /** Nó preso em ciclo de parent_id (inclui auto-pai); exibido como raiz. */
  inCycle: boolean;
  /** Casa com o filtro cliente ativo (ancestrais de contexto não casam). */
  isMatch: boolean;
}

export interface LocationHierarchy<T extends AdminLocationListItem> {
  roots: AdminLocationNode<T>[];
  /** Locations únicos carregados (sem duplicados por id). */
  total: number;
  orphanCount: number;
  cycleCount: number;
  duplicateCount: number;
}

export interface LocationStats {
  total: number;
  withCoordinates: number;
  needsRefinement: number;
  neighborhoods: number;
}

export function hasCenterCoordinates(item: AdminLocationListItem): boolean {
  const { center_latitude: lat, center_longitude: lng } = item.metadata ?? {};
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lng === 'number' &&
    Number.isFinite(lng)
  );
}

function uniqueById<T extends AdminLocationListItem>(
  flat: readonly T[],
): { unique: T[]; duplicateCount: number } {
  const seen = new Set<string>();
  const unique: T[] = [];
  let duplicateCount = 0;
  for (const item of flat) {
    if (seen.has(item.id)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(item.id);
    unique.push(item);
  }
  return { unique, duplicateCount };
}

/**
 * Monta a hierarquia sem perder nenhum location único: órfão (pai ausente
 * da lista) e nó em ciclo viram raízes sinalizadas, com os descendentes
 * alcançáveis mantidos aninhados.
 */
export function buildLocationHierarchy<T extends AdminLocationListItem>(
  flat: readonly T[],
  matchIds?: ReadonlySet<string>,
): LocationHierarchy<T> {
  const { unique, duplicateCount } = uniqueById(flat);
  const nodes = new Map<string, AdminLocationNode<T>>();
  for (const item of unique) {
    nodes.set(item.id, {
      item,
      children: [],
      orphanParentId: null,
      inCycle: false,
      isMatch: matchIds ? matchIds.has(item.id) : true,
    });
  }

  const roots: AdminLocationNode<T>[] = [];
  let orphanCount = 0;
  for (const item of unique) {
    const node = nodes.get(item.id)!;
    if (!item.parent_id) {
      roots.push(node);
      continue;
    }
    if (item.parent_id === item.id) {
      node.inCycle = true;
      roots.push(node);
      continue;
    }
    const parent = nodes.get(item.parent_id);
    if (!parent) {
      node.orphanParentId = item.parent_id;
      orphanCount += 1;
      roots.push(node);
      continue;
    }
    parent.children.push(node);
  }

  // Membros de ciclo de parent_id: seguindo os pais a partir de um nó,
  // revisitar um nó do caminho fecha um ciclo (o segmento revisitado).
  const cycleMembers = new Set<string>();
  for (const item of unique) {
    const path: string[] = [];
    const indexInPath = new Map<string, number>();
    let current: T | undefined = item;
    while (current?.parent_id && current.parent_id !== current.id) {
      if (indexInPath.has(current.id)) {
        path.slice(indexInPath.get(current.id)).forEach((id) => cycleMembers.add(id));
        break;
      }
      if (cycleMembers.has(current.id)) break;
      indexInPath.set(current.id, path.length);
      path.push(current.id);
      current = nodes.get(current.parent_id)?.item;
    }
  }
  for (const id of cycleMembers) nodes.get(id)!.inCycle = true;

  // Nós inalcançáveis a partir das raízes estão presos em ciclo. Promove
  // um membro de cada ciclo a raiz (desanexado do pai) mantendo os demais
  // membros e descendentes aninhados: nada some, nada recursa infinito.
  const reachable = new Set<string>();
  const visit = (node: AdminLocationNode<T>) => {
    if (reachable.has(node.item.id)) return;
    reachable.add(node.item.id);
    node.children.forEach(visit);
  };
  roots.forEach(visit);

  for (const item of unique) {
    if (reachable.has(item.id) || !cycleMembers.has(item.id)) continue;
    const node = nodes.get(item.id)!;
    const parent = item.parent_id ? nodes.get(item.parent_id) : undefined;
    if (parent) {
      parent.children = parent.children.filter((child) => child !== node);
    }
    roots.push(node);
    visit(node);
  }

  return {
    roots,
    total: unique.length,
    orphanCount,
    cycleCount: cycleMembers.size + unique.filter((item) => item.parent_id === item.id).length,
    duplicateCount,
  };
}

/** Estatísticas sobre a lista inteira, em qualquer profundidade. */
export function computeLocationStats(
  flat: readonly AdminLocationListItem[],
): LocationStats {
  const { unique } = uniqueById(flat);
  return {
    total: unique.length,
    withCoordinates: unique.filter(hasCenterCoordinates).length,
    needsRefinement: unique.filter(
      (item) => item.metadata?.coordinates_needs_refinement === true,
    ).length,
    neighborhoods: unique.filter(
      (item) => item.type === 'neighborhood' || item.type === 'district',
    ).length,
  };
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export interface FilteredLocationHierarchy<T extends AdminLocationListItem> {
  hierarchy: LocationHierarchy<T>;
  /** Quantos locations casam com o filtro (sem ancestrais de contexto). */
  matchCount: number;
  /** Quantos locations únicos foram carregados no total. */
  totalCount: number;
  isFiltering: boolean;
}

/**
 * Filtro cliente por nome/slug/full_name/tipo/caminho (sem acento/caixa).
 * Quem casa aparece com os ancestrais como contexto; matchCount conta só
 * quem casa, para a página sinalizar "X de Y" em vez de fingir que a
 * lista filtrada é a lista inteira.
 */
export function filterLocationHierarchy<T extends AdminLocationListItem>(
  flat: readonly T[],
  query: string,
): FilteredLocationHierarchy<T> {
  const { unique, duplicateCount } = uniqueById(flat);
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return {
      hierarchy: { ...buildLocationHierarchy(unique), duplicateCount },
      matchCount: unique.length,
      totalCount: unique.length,
      isFiltering: false,
    };
  }

  const byId = new Map(unique.map((item) => [item.id, item]));
  const matchIds = new Set<string>();
  for (const item of unique) {
    const haystack = normalizeSearchText(
      `${item.name} ${item.slug} ${item.full_name} ${item.type} ${item.geographic_path}`,
    );
    if (haystack.includes(normalizedQuery)) matchIds.add(item.id);
  }

  const visibleIds = new Set<string>(matchIds);
  for (const id of matchIds) {
    let parentId = byId.get(id)?.parent_id ?? null;
    const guard = new Set<string>([id]);
    while (parentId && byId.has(parentId) && !guard.has(parentId)) {
      visibleIds.add(parentId);
      guard.add(parentId);
      parentId = byId.get(parentId)?.parent_id ?? null;
    }
  }

  const visible = unique.filter((item) => visibleIds.has(item.id));
  return {
    hierarchy: { ...buildLocationHierarchy(visible, matchIds), duplicateCount },
    matchCount: matchIds.size,
    totalCount: unique.length,
    isFiltering: true,
  };
}

export type LocationsListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'empty' }
  | { kind: 'ready'; stale: boolean };

/**
 * Erro de carga não é lista vazia: sem nada carregado, erro tem tela
 * própria com retry; com dados de uma carga anterior, a lista continua
 * visível mas sinalizada como possivelmente desatualizada.
 */
export function resolveLocationsListState(input: {
  loading: boolean;
  hasLoadError: boolean;
  totalLoaded: number;
}): LocationsListState {
  if (input.loading && input.totalLoaded === 0) return { kind: 'loading' };
  if (input.hasLoadError && input.totalLoaded === 0) return { kind: 'error' };
  if (input.totalLoaded === 0) return { kind: 'empty' };
  return { kind: 'ready', stale: input.hasLoadError };
}
