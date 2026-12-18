/**
 * LocationRepositorySupabase
 *
 * Implementação canônica de ILocationRepository usando Supabase.
 *
 * Contrato público único para LocationService e consumidores territoriais.
 */
import { logger } from '@/shared/utils/logger';
import { isValidUUID } from '@/shared/utils/validation';
import { sanitizeForILike } from '@/shared/utils/sqlSanitization';
import { supabase } from '@/integrations/supabase';
import { LocationErrorCode } from '../types/index';
import { LocationError } from '../errors/LocationError';
import type { ILocationRepository } from './ILocationRepository';
import type { Location, LocationType, LocationStatus } from '../types/index';
import { LOCATION_PAGINATION } from '../types/index';
const TABLE = 'locations';

/**
 * Projeção enxuta (#305): só as colunas do tipo Location do domínio.
 * Nenhuma leitura deste repositório usa select('*').
 */
const LOCATION_COLUMNS =
  'id,parent_id,type,slug,name,full_name,geographic_path,status,metadata,created_at,updated_at';

/** Converte row do banco para o tipo Location do domínio */
function rowToLocation(row: Record<string, unknown>): Location {
  return {
    id: row.id as string,
    parent_id: (row.parent_id as string | null) ?? null,
    type: row.type as LocationType,
    slug: row.slug as string,
    name: row.name as string,
    full_name: row.full_name as string,
    geographic_path: row.geographic_path as string,
    status: row.status as LocationStatus,
    metadata: (row.metadata as Location['metadata']) ?? {},
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

/**
 * Payload de lista sem `error` mas também sem array é resposta inválida,
 * não "território vazio": converter para [] apresentava falha/truncamento
 * como resultado real (onda 297B).
 */
function requireRows(data: unknown, context: string): Record<string, unknown>[] {
  if (!Array.isArray(data)) {
    throw new LocationError(
      LocationErrorCode.DATABASE_ERROR,
      `Resposta invalida ao ler locations (${context}): payload nao e lista.`,
    );
  }
  return data as Record<string, unknown>[];
}

/** `count: exact` ausente/incoerente não vira total_count 0 falso. */
function requireCount(count: number | null, rowCount: number, context: string): number {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < rowCount) {
    throw new LocationError(
      LocationErrorCode.DATABASE_ERROR,
      `Resposta invalida ao ler locations (${context}): total ausente ou incoerente.`,
    );
  }
  return count;
}

export class LocationRepositorySupabase implements ILocationRepository {
  async findById(id: string): Promise<Location | null> {
    const { data, error } = await supabase
      .from(TABLE)
      .select(LOCATION_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);
    if (!data) return null;
    return rowToLocation(data);
  }

  async findByPath(path: string): Promise<Location | null> {
    const { data, error } = await supabase
      .from(TABLE)
      .select(LOCATION_COLUMNS)
      .eq('geographic_path', path)
      .maybeSingle();

    if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);
    if (!data) return null;
    return rowToLocation(data);
  }

  async findActiveStateByName(name: string): Promise<Location | null> {
    // Nome exato case-insensitive via SSOT: "%"/"*" crus casavam
    // qualquer estado (onda 280).
    const sanitizedName = sanitizeForILike(name);
    if (!sanitizedName) return null;

    const { data, error } = await supabase
      .from(TABLE)
      .select(LOCATION_COLUMNS)
      .eq('type', 'state')
      .eq('status', 'active')
      .ilike('name', sanitizedName)
      .maybeSingle();

    if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);
    if (!data) return null;
    return rowToLocation(data);
  }

  async findBySlugWithinParent(slug: string, parent_id: string): Promise<Location | null> {
    const { data, error } = await supabase
      .from(TABLE)
      .select(LOCATION_COLUMNS)
      .eq('slug', slug)
      .eq('parent_id', parent_id)
      .maybeSingle();

    if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);
    if (!data) return null;
    return rowToLocation(data);
  }

  async findAncestors(location_id: string, include_self = false): Promise<Location[]> {
    // Resolve a cadeia de ancestrais iterativamente, fail-closed (297B):
    // sem include_self o próprio nó NÃO é ancestral; location inexistente,
    // pai pendurado e ciclo lançam em vez de devolver cadeia vazia/
    // truncada ou girar para sempre.
    const self = await this.findById(location_id);
    if (!self) {
      throw new LocationError(
        LocationErrorCode.LOCATION_NOT_FOUND,
        `Location ${location_id} not found`,
      );
    }

    const ancestors: Location[] = include_self ? [self] : [];
    const visited = new Set<string>([self.id]);
    let current: Location = self;

    while (current.parent_id) {
      if (visited.has(current.parent_id)) {
        throw new LocationError(
          LocationErrorCode.CIRCULAR_REFERENCE,
          `Circular hierarchy detected at location ${current.parent_id}`,
        );
      }
      const parent = await this.findById(current.parent_id);
      if (!parent) {
        throw new LocationError(
          LocationErrorCode.PARENT_NOT_FOUND,
          `Parent ${current.parent_id} of location ${current.id} not found`,
        );
      }
      visited.add(parent.id);
      ancestors.push(parent);
      current = parent;
    }

    return ancestors;
  }

  async findDescendants(
    location_id: string,
    options: {
      include_self?: boolean;
      max_depth?: number;
      page?: number;
      page_size?: number;
    }
  ): Promise<{ locations: Location[]; total_count: number }> {
    const page = options.page ?? LOCATION_PAGINATION.DEFAULT_PAGE;
    const page_size = options.page_size ?? LOCATION_PAGINATION.DEFAULT_PAGE_SIZE;
    const offset = (page - 1) * page_size;

    // Busca todos os descendentes via path prefix — eficiente com índice em geographic_path
    const self = await this.findById(location_id);
    if (!self) return { locations: [], total_count: 0 };

    // Path do banco também passa pelo SSOT antes de virar padrão
    // like/.or(): wildcard ou separador gravado não alarga a árvore.
    const safePath = sanitizeForILike(self.geographic_path);
    const pathPrefix = safePath + '/';

    let query = supabase
      .from(TABLE)
      .select(LOCATION_COLUMNS, { count: 'exact' })
      .like('geographic_path', `${pathPrefix}%`)
      .order('geographic_path', { ascending: true })
      .range(offset, offset + page_size - 1);

    if (options.include_self) {
      // Inclui o próprio nó: path = pathPrefix sem trailing slash OU começa com pathPrefix
      query = supabase
        .from(TABLE)
        .select(LOCATION_COLUMNS, { count: 'exact' })
        .or(`geographic_path.eq.${safePath},geographic_path.like.${pathPrefix}%`)
        .order('geographic_path', { ascending: true })
        .range(offset, offset + page_size - 1);
    }

    const { data, error, count } = await query;
    if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);

    const rows = requireRows(data, 'findDescendants');
    return {
      locations: rows.map(rowToLocation),
      total_count: requireCount(count, rows.length, 'findDescendants'),
    };
  }

  async findChildren(
    location_id: string,
    options: {
      type?: LocationType;
      status?: LocationStatus;
      page?: number;
      page_size?: number;
    }
  ): Promise<{ locations: Location[]; total_count: number }> {
    // SSOT - Validação: location_id deve ser UUID canônico (nil/max fora)
    if (!isValidUUID(location_id)) {
      logger.warn(` LocationRepository.findChildren: Invalid UUID format for location_id: ${location_id}`);
      throw new LocationError(
        LocationErrorCode.INVALID_LOCATION_ID,
        `Invalid location_id for findChildren: ${location_id}`,
      );
    }

    const page = options.page ?? LOCATION_PAGINATION.DEFAULT_PAGE;
    const page_size = options.page_size ?? LOCATION_PAGINATION.DEFAULT_PAGE_SIZE;
    const offset = (page - 1) * page_size;

    let query = supabase
      .from(TABLE)
      .select(LOCATION_COLUMNS, { count: 'exact' })
      .eq('parent_id', location_id)
      .order('name', { ascending: true })
      .range(offset, offset + page_size - 1);

    if (options.type) {
      query = query.eq('type', options.type);
    }

    if (options.status) {
      query = query.eq('status', options.status);
    }

    const { data, error, count } = await query;
    if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);

    const rows = requireRows(data, 'findChildren');
    return {
      locations: rows.map(rowToLocation),
      total_count: requireCount(count, rows.length, 'findChildren'),
    };
  }

  async findAll(): Promise<Location[]> {
    const pageSize = 1000;
    let from = 0;
    const rows: Record<string, unknown>[] = [];

    while (true) {
      const { data, error } = await supabase
        .from(TABLE)
        .select(LOCATION_COLUMNS)
        .order('geographic_path', { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);

      const page = requireRows(data, 'findAll');
      rows.push(...page);
      if (page.length < pageSize) break;
      from += pageSize;
    }

    return rows.map(rowToLocation);
  }

  /**
   * Ativas dos tipos informados, filtradas e paginadas no servidor (#305).
   * O seletor público lê só city/district/neighborhood ativos em vez de
   * varrer as ~16 mil linhas da tabela via findAll.
   */
  async findActiveByTypes(types: LocationType[]): Promise<Location[]> {
    if (types.length === 0) return [];
    const pageSize = 1000;
    let from = 0;
    const rows: Record<string, unknown>[] = [];

    while (true) {
      const { data, error } = await supabase
        .from(TABLE)
        .select(LOCATION_COLUMNS)
        .eq('status', 'active')
        .in('type', types)
        .order('geographic_path', { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);

      const page = requireRows(data, 'findActiveByTypes');
      rows.push(...page);
      if (page.length < pageSize) break;
      from += pageSize;
    }

    return rows.map(rowToLocation);
  }

  /** Ativas dos tipos sob prefixo de path, servidor + projeção enxuta (#305). */
  async findActiveByTypesAndPathPrefix(types: LocationType[], rawPathPrefix: string): Promise<Location[]> {
    // Prefixo montado com código do usuário (ex.: UF) passa pelo
    // SSOT: "%" cru listava a árvore inteira (onda 280).
    const pathPrefix = sanitizeForILike(rawPathPrefix);
    if (types.length === 0 || !pathPrefix) return [];
    const pageSize = 1000;
    let from = 0;
    const rows: Record<string, unknown>[] = [];
    while (true) {
      const { data, error } = await supabase
        .from(TABLE)
        .select(LOCATION_COLUMNS)
        .eq('status', 'active')
        .in('type', types)
        .like('geographic_path', `${pathPrefix.replace(/\/+$/, '')}/%`)
        .order('geographic_path', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);
      const page = requireRows(data, 'findActiveByTypesAndPathPrefix');
      rows.push(...page);
      if (page.length < pageSize) break;
      from += pageSize;
    }
    return rows.map(rowToLocation);
  }

  /** Localizações por IDs, projeção enxuta (#305), em lotes de 500. */
  async findByIds(ids: string[]): Promise<Location[]> {
    const unique = [...new Set(ids)].filter(Boolean);
    if (unique.length === 0) return [];

    const rows: Record<string, unknown>[] = [];
    for (let from = 0; from < unique.length; from += 500) {
      const { data, error } = await supabase
        .from(TABLE)
        .select(LOCATION_COLUMNS)
        .in('id', unique.slice(from, from + 500));

      if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message, { dbCode: error.code });
      if (!data) throw new LocationError(LocationErrorCode.DATABASE_ERROR, 'findByIds: resposta vazia do banco');
      rows.push(...(data as Record<string, unknown>[]));
    }
    return rows.map(rowToLocation);
  }

  /**
   * Filhos ativos diretos (pai+tipo), projeção enxuta e paginação completa.
   * Ordem name+id determinística entre páginas. Erro lança (erro != vazio):
   * é a leitura que a landing estadual delega em vez de varrer `locations`.
   */
  async findActiveChildren(parentId: string, type: LocationType): Promise<Location[]> {
    const pageSize = 1000;
    let from = 0;
    const rows: Record<string, unknown>[] = [];

    while (true) {
      const { data, error } = await supabase
        .from(TABLE)
        .select(LOCATION_COLUMNS)
        .eq('parent_id', parentId)
        .eq('type', type)
        .eq('status', 'active')
        .order('name', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message, { dbCode: error.code });

      const page = (data ?? []) as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < pageSize) break;
      from += page.length;
    }

    return rows.map(rowToLocation);
  }

  /** Contagem de ativos de um tipo. Erro lança — nunca vira 0. */
  async countActiveByType(type: LocationType): Promise<number> {
    const { count, error } = await supabase
      .from(TABLE)
      .select('id', { count: 'exact', head: true })
      .eq('type', type)
      .eq('status', 'active');

    if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);
    if (typeof count !== 'number') {
      throw new LocationError(
        LocationErrorCode.DATABASE_ERROR,
        `countActiveByType(${type}) returned no count.`,
      );
    }
    return count;
  }

  /** Filhos ativos de um tipo por pai. Erro em qualquer pai lança. */
  async countActiveChildrenByParent(
    parentIds: string[],
    type: LocationType,
  ): Promise<Map<string, number>> {
    const unique = [...new Set(parentIds)].filter(Boolean);
    const entries = await Promise.all(
      unique.map(async (parentId) => {
        const { count, error } = await supabase
          .from(TABLE)
          .select('id', { count: 'exact', head: true })
          .eq('parent_id', parentId)
          .eq('type', type)
          .eq('status', 'active');

        if (error) throw new LocationError(LocationErrorCode.DATABASE_ERROR, error.message);
        if (typeof count !== 'number') {
          throw new LocationError(
            LocationErrorCode.DATABASE_ERROR,
            `countActiveChildrenByParent(${parentId}, ${type}) returned no count.`,
          );
        }
        return [parentId, count] as const;
      }),
    );
    return new Map(entries);
  }
}
