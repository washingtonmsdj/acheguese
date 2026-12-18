/**
 * Gastronomy queries - core read model.
 *
 * Ponte client do portal com a empresa (SSOT unico): atributos e
 * endereco vem de `business_data` (+ join `addresses`), horario vem da
 * tabela `business_hours` — as colunas JSON de `business_data` sao
 * sombra derivada (escritas pelo broker, nao por toda edicao de
 * horario) e nao sao lidas aqui. Erro de leitura lanca (erro != vazio): ausencia
 * real devolve `null`/`[]`, falha devolve excecao para a tela mostrar
 * erro com retry, nunca "nenhum restaurante".
 */
import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import { BusinessService } from './BusinessService';
import {
  PUBLIC_BUSINESS_ROLES,
  PUBLIC_BUSINESS_STATUS,
} from '../constants/businessVisibility';
import type { BusinessHours } from '../types/Business';
import { BusinessHoursService } from '../BusinessHoursService';
import type { Business } from '../types';
import { applyTerritoryFilter } from '@/core/location/utils';
import type { TerritoryFilter } from '@/core/location/types';
import { resolveLocationDescendants } from '@/core/location/utils/resolveLocationDescendants';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { profileService } from '@/core/profiles/services/ProfileService';
import { buildSafeOrILikeFilters } from '@/shared/utils/sqlSanitization';
import { fetchAllRows, fetchAllRowsInChunks } from '@/shared/utils/exhaustiveRead';
import {
  isValidId,
  isValidTerritoryParams,
} from '@/shared/validation';
import {
  businessHoursRowsToSchedule,
  isOpenNow,
  type BusinessHoursRow,
} from '../utils/openingHoursHelpers';
import type {
  GastronomyBusiness,
  GastronomyBusinessFilters,
  GastronomyProfile,
  BusinessDataWithProfiles,
  TerritorySlugParams,
  PaginatedGastronomyBusinesses,
} from '../types';

type BusinessRow = BusinessDataWithProfiles & { business_name?: string; profile_id: string };
type HydratedProfile = Awaited<ReturnType<typeof profileService.getProfilesByIds>>[number];

type QueryError = { message?: string | null };

type QueryArrayResult<T> = {
  data: T[] | null;
  error: QueryError | null;
};

type QuerySingleResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type QueryBuilder<T extends object> = PromiseLike<QueryArrayResult<T>> & {
  select(columns?: string): QueryBuilder<T>;
  eq(column: string, value: unknown): QueryBuilder<T>;
  in(column: string, values: readonly unknown[]): QueryBuilder<T>;
  or(filter: string): QueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
  range(from: number, to: number): QueryBuilder<T>;
  maybeSingle(): Promise<QuerySingleResult<T>>;
};

type GastronomyQueriesDbClient = {
  from<T extends object>(table: string): QueryBuilder<T>;
};

const gastronomyQueriesDb = supabase as unknown as GastronomyQueriesDbClient;

/**
 * Colunas publicas de gastronomy_profiles (contrato GastronomyProfile).
 * Lista explicita em vez de select('*'): plan_tier/capabilities/
 * versao de nicho sao internas e nao saem na leitura publica.
 * Coluna publica nova entra nesta lista e no snapshot juntos.
 * metadata ainda sai crua neste recorte (freeze do inspetor
 * #660): a projecao sanitizada da fase 6 troca esta coluna
 * depois do expand aplicado e do smoke.
 */
export const PUBLIC_GASTRONOMY_PROFILE_COLUMNS =
  'id, business_id, niche_key, cuisine_type, cuisine_subtypes, price_range, ' +
  'delivery_enabled, takeout_enabled, dine_in_enabled, delivery_fee, ' +
  'delivery_time_min, delivery_time_max, minimum_order, accepts_reservations, ' +
  'has_parking, has_wifi, has_accessibility, has_kids_area, has_live_music, ' +
  'seating_capacity, status, metadata, created_at, updated_at';

const BUSINESS_WITH_ADDRESS_SELECT = `
  *,
  address:addresses!address_id(*),
  location:locations!location_id(*)
`;

// ============================================================
// HELPERS INTERNOS
// ============================================================

/** Erro de leitura nunca vira vazio: lanca para o React Query marcar erro. */
function throwQueryError(context: string, error: QueryError): never {
  logger.error(`[GastronomyQueries] ${context}:`, error);
  throw new Error(error.message || context);
}

type BusinessHoursTableRow = BusinessHoursRow & { business_id: string };

/**
 * Horario SSOT da empresa: linhas de `business_hours` por business_data.id,
 * convertidas ao contrato canonico `horario_funcionamento`. Empresa sem
 * linha fica fora do mapa (horario nao informado), nao "fechada".
 */
async function fetchBusinessHoursMap(
  businessDataIds: string[],
): Promise<Map<string, BusinessHours>> {
  const ids = [...new Set(businessDataIds)].filter(Boolean);
  const map = new Map<string, BusinessHours>();
  if (!ids.length) {
    return map;
  }

  const { data, error } =
    await BusinessHoursService.listHoursForBusinesses(ids);
  if (error) {
    throwQueryError('Error fetching business_hours', { message: error });
  }

  const rowsByBusiness = new Map<string, BusinessHoursTableRow[]>();
  for (const row of data || []) {
    const rows = rowsByBusiness.get(row.business_id) ?? [];
    rows.push(row);
    rowsByBusiness.set(row.business_id, rows);
  }
  for (const [businessId, rows] of rowsByBusiness) {
    const schedule = businessHoursRowsToSchedule(rows);
    if (schedule) {
      map.set(businessId, schedule);
    }
  }
  return map;
}

async function fetchActiveGastronomyProfileByBusinessDataId(
  businessDataId: string,
): Promise<GastronomyProfile | null> {
  const { data, error } = await gastronomyQueriesDb
    .from<GastronomyProfile>('gastronomy_profiles')
    .select(PUBLIC_GASTRONOMY_PROFILE_COLUMNS)
    .eq('business_id', businessDataId)
    .eq('status', 'active')
    .maybeSingle();

  if (error) {
    throwQueryError('Error fetching profile by business_data.id', error);
  }

  return data;
}


async function fetchActiveGastronomyProfilesByBusinessIds(
  businessIds: string[],
): Promise<GastronomyProfile[]> {
  const { data, error } = await fetchAllRowsInChunks<GastronomyProfile, string>(
    [...new Set(businessIds)],
    (chunk, from, to) =>
      gastronomyQueriesDb
        .from<GastronomyProfile>('gastronomy_profiles')
        .select(PUBLIC_GASTRONOMY_PROFILE_COLUMNS)
        .in('business_id', chunk)
        .eq('status', 'active')
        .order('business_id', { ascending: true })
        .range(from, to),
  );
  if (error) {
    throwQueryError('Error fetching gastronomy profiles', error);
  }
  return data || [];
}

/**
 * Resolve filtro territorial hierarquico
 */
async function resolveHierarchicalTerritoryFilter(
  territoryFilter?: TerritoryFilter,
): Promise<TerritoryFilter | undefined> {
  if (!territoryFilter) {
    return territoryFilter;
  }

  // Falha ao resolver o territorio nao pode virar filtro errado em
  // silencio (lista de outro territorio ou vazia): erro propaga.
  return resolveLocationDescendants(territoryFilter);
}

/**
 * Carrega mapa de perfis
 */
async function loadProfilesMap(profileIds: string[]) {
  if (!profileIds.length) {
    return new Map<string, HydratedProfile>();
  }

  const profiles = await profileService.getProfilesByIds(profileIds);
  return new Map<string, HydratedProfile>(profiles.map((profile) => [profile.id, profile]));
}

/**
 * Build base query para perfis gastronomicos
 */
function buildProfilesQuery(
  filters: GastronomyBusinessFilters = {},
  columns: string = '*',
) {
  let query = gastronomyQueriesDb
    .from<GastronomyProfile>('gastronomy_profiles')
    .select(columns)
    .eq('status', 'active');

  if (filters.cuisine_type) {
    query = query.eq('cuisine_type', filters.cuisine_type);
  }

  if (filters.price_range) {
    query = query.eq('price_range', filters.price_range);
  }

  if (filters.delivery_enabled !== undefined) {
    query = query.eq('delivery_enabled', filters.delivery_enabled);
  }

  if (filters.takeout_enabled !== undefined) {
    query = query.eq('takeout_enabled', filters.takeout_enabled);
  }

  if (filters.dine_in_enabled !== undefined) {
    query = query.eq('dine_in_enabled', filters.dine_in_enabled);
  }

  if (filters.accepts_reservations !== undefined) {
    query = query.eq('accepts_reservations', filters.accepts_reservations);
  }

  if (filters.has_parking !== undefined) {
    query = query.eq('has_parking', filters.has_parking);
  }

  if (filters.has_wifi !== undefined) {
    query = query.eq('has_wifi', filters.has_wifi);
  }

  if (filters.has_accessibility !== undefined) {
    query = query.eq('has_accessibility', filters.has_accessibility);
  }

  return query;
}

/**
 * Mapeia registro business_data para GastronomyBusiness
 */
async function mapRecordToGastronomyBusiness(
  record: BusinessRow,
  params: {
    profilesMap?: Map<string, HydratedProfile>;
    gastronomyProfilesMap?: Map<string, GastronomyProfile>;
    businessHoursMap?: Map<string, BusinessHours>;
  } = {},
): Promise<GastronomyBusiness | null> {
  const profile =
    params.gastronomyProfilesMap?.get(record.id) ??
    (await getGastronomyProfile(record.id));

  if (!profile) {
    return null;
  }

  const hydratedProfilesMap =
    params.profilesMap ??
    (await loadProfilesMap(record.profile_id ? [record.profile_id] : []));

  const business = BusinessService.toBusinessReadModel({
    ...record,
    profiles: hydratedProfilesMap.get(record.profile_id) || {
      id: record.profile_id,
      name: record.business_name || 'Empresa',
    },
  } as BusinessDataWithProfiles);

  const businessHoursMap =
    params.businessHoursMap ?? (await fetchBusinessHoursMap([record.id]));

  return {
    ...business,
    // Horario SSOT e a tabela business_hours; a sombra JSON de
    // business_data nao atravessa para o portal.
    horario_funcionamento: businessHoursMap.get(record.id),
    business_data_id: record.id,
    gastronomy_profile: profile,
  };
}

/**
 * Busca registros de business_data
 */
async function fetchBusinessDataRecords(params: {
  filters?: GastronomyBusinessFilters;
  businessIds?: string[];
  pageParam?: number;
  pageSize?: number;
}) {
  const { filters = {}, businessIds, pageParam, pageSize } = params;

  // Busca informada mas impesquisavel (ex.: "%%%") falha fechado sem
  // consultar: sem filtro de texto, todas as empresas voltariam como
  // se tivessem casado. So espacos = listagem, nao busca.
  const searchFilters = filters.search?.trim()
    ? buildSafeOrILikeFilters(['business_name', 'description'], filters.search)
    : [];
  if (filters.search?.trim() && searchFilters.length === 0) return [];

  let effectiveBusinessIds = businessIds;
  if (!effectiveBusinessIds) {
    const { data: gastronomyProfiles, error: profileError } = await fetchAllRows(
      (from, to) =>
        buildProfilesQuery(filters, 'business_id')
          .order('business_id', { ascending: true })
          .range(from, to),
    );

    if (profileError) {
      throwQueryError('Error fetching gastronomy profiles', profileError);
    }

    effectiveBusinessIds = (gastronomyProfiles || []).map((profile) => profile.business_id);
  }

  if (!effectiveBusinessIds?.length) {
    return [];
  }

  const territoryFilter = await resolveHierarchicalTerritoryFilter(filters.territoryFilter);
  const buildQuery = (chunk: string[]) => {
    let query = gastronomyQueriesDb
      .from<BusinessRow>('business_data')
      .select(BUSINESS_WITH_ADDRESS_SELECT)
      .eq('status', PUBLIC_BUSINESS_STATUS)
      .in('id', chunk)
      .in('business_role', [...PUBLIC_BUSINESS_ROLES]);

    if (territoryFilter && territoryFilter.scope !== 'none') {
      query = applyTerritoryFilter(query, territoryFilter);
    }

    // Um .or() por termo: AND entre termos, variante sem acento em
    // cada um ("hamburguer" casa nome acentuado; frase nao precisa
    // ser substring contigua).
    for (const searchFilter of searchFilters) {
      query = query.or(searchFilter);
    }

    return query
      .order('is_premium', { ascending: false })
      .order('rating', { ascending: false })
      .order('id', { ascending: true });
  };

  const isPaged = typeof pageParam === 'number' && typeof pageSize === 'number';
  // "Aberto agora" filtra pelo horario do Gestor antes de paginar; o
  // caminho paginado no banco cortaria a pagina antes do filtro.
  if (isPaged && !filters.is_open_now && effectiveBusinessIds.length <= 100) {
    const { data, error } = await buildQuery(effectiveBusinessIds).range(
      pageParam * pageSize,
      (pageParam + 1) * pageSize - 1,
    );
    if (error) {
      throwQueryError('Error fetching business_data', error);
    }
    return (data || []) as BusinessRow[];
  }

  // Sem pagina declarada (ou pagina sobre ids demais para uma URL so):
  // conjunto inteiro por lote, ordem global reaplicada no cliente e a
  // pagina cortada depois — nunca truncamento silencioso do PostgREST.
  const { data, error } = await fetchAllRowsInChunks<BusinessRow, string>(
    [...new Set(effectiveBusinessIds)],
    (chunk, from, to) => buildQuery(chunk).range(from, to),
  );

  if (error) {
    throwQueryError('Error fetching business_data', error);
  }

  const openNowRecords = (data || []) as BusinessRow[];
  const sorted = [...openNowRecords].sort((a, b) => {
    const premiumA = (a as { is_premium?: boolean }).is_premium ? 1 : 0;
    const premiumB = (b as { is_premium?: boolean }).is_premium ? 1 : 0;
    const ratingA = typeof a.rating === 'number' ? a.rating : 0;
    const ratingB = typeof b.rating === 'number' ? b.rating : 0;
    return premiumB - premiumA || ratingB - ratingA || a.id.localeCompare(b.id);
  });

  return isPaged ? sorted.slice(pageParam * pageSize, (pageParam + 1) * pageSize) : sorted;
}

// ============================================================
// QUERIES PUBLICAS - Gastronomia
// ============================================================

/**
 * Hidrata registros com perfil gastronomico, perfil publico e horario
 * SSOT em lote. Registro sem perfil gastronomico ativo sai da lista
 * (ausencia real); erro de leitura ja lancou nas buscas em lote.
 */
async function hydrateRecords(
  records: BusinessRow[],
): Promise<GastronomyBusiness[]> {
  if (!records.length) {
    return [];
  }

  const businessIds = records.map((record) => record.id);
  const [profiles, businessHoursMap] = await Promise.all([
    fetchActiveGastronomyProfilesByBusinessIds(businessIds),
    fetchBusinessHoursMap(businessIds),
  ]);
  const gastronomyProfilesMap = new Map(
    profiles.map((profile) => [profile.business_id, profile]),
  );
  const profileIds = records.map((record) => record.profile_id).filter(Boolean);
  const profilesMap = await loadProfilesMap(profileIds);

  const businesses = await Promise.all(
    records.map((record) =>
      mapRecordToGastronomyBusiness(record, {
        profilesMap,
        gastronomyProfilesMap,
        businessHoursMap,
      }),
    ),
  );
  return businesses.filter(
    (business): business is GastronomyBusiness => business !== null,
  );
}

/**
 * Aberto-agora coerente: mesmo SSOT de horario (business_hours) e mesma
 * regra do card/detalhe (`isOpenNow`, ciente de virada de meia-noite).
 * Horario nao informado nao e "aberto".
 */
function applyOpenNowFilter(
  businesses: GastronomyBusiness[],
  filters: GastronomyBusinessFilters,
): GastronomyBusiness[] {
  if (!filters.is_open_now) {
    return businesses;
  }
  return businesses.filter((business) =>
    isOpenNow(business.horario_funcionamento),
  );
}

/**
 * Buscar perfil gastronomico por business_id.
 * `null` = sem perfil ativo; erro de leitura lanca.
 */
export async function getGastronomyProfile(businessId: string): Promise<GastronomyProfile | null> {
  if (!isValidId(businessId)) {
    logger.warn('[GastronomyQueries] Invalid business ID provided:', businessId);
    return null;
  }

  const directProfile = await fetchActiveGastronomyProfileByBusinessDataId(businessId);
  if (directProfile) {
    return directProfile;
  }

  const resolvedBusinessDataId = await BusinessService.getBusinessDataIdByProfileId(businessId);
  if (!resolvedBusinessDataId || resolvedBusinessDataId === businessId) {
    return null;
  }

  return fetchActiveGastronomyProfileByBusinessDataId(resolvedBusinessDataId);
}

/**
 * Buscar negocio gastronomico por slug ou ID.
 * `null` = nao encontrado/sem perfil; erro de leitura lanca.
 */
export async function getGastronomyBusiness(identifier: string): Promise<GastronomyBusiness | null> {
  const normalizedIdentifier = identifier.trim();

  if (!normalizedIdentifier) {
    logger.warn('[GastronomyQueries] Invalid identifier provided:', identifier);
    return null;
  }

  const { data: bySlug, error: slugError } = await gastronomyQueriesDb
    .from<BusinessRow>('business_data')
    .select(BUSINESS_WITH_ADDRESS_SELECT)
    .eq('status', PUBLIC_BUSINESS_STATUS)
    .in('business_role', [...PUBLIC_BUSINESS_ROLES])
    .eq('slug', normalizedIdentifier)
    .maybeSingle();

  if (slugError) {
    throwQueryError('Error resolving business by slug', slugError);
  }

  if (bySlug) {
    return mapRecordToGastronomyBusiness(bySlug);
  }

  if (!isValidId(normalizedIdentifier)) {
    return null;
  }

  const { data: byId, error: idError } = await gastronomyQueriesDb
    .from<BusinessRow>('business_data')
    .select(BUSINESS_WITH_ADDRESS_SELECT)
    .eq('status', PUBLIC_BUSINESS_STATUS)
    .in('business_role', [...PUBLIC_BUSINESS_ROLES])
    .eq('id', normalizedIdentifier)
    .maybeSingle();

  if (idError) {
    throwQueryError('Error resolving business by id', idError);
  }
  if (!byId) {
    return null;
  }

  return mapRecordToGastronomyBusiness(byId);
}

/**
 * Buscar negocio gastronomico por slug territorial.
 * `null` = territorio/negocio nao encontrado; erro de leitura lanca.
 */
export async function getGastronomyBusinessByTerritorySlug(
  params: TerritorySlugParams,
): Promise<GastronomyBusiness | null> {
  if (!isValidTerritoryParams(params)) {
    logger.warn('[GastronomyQueries] Invalid territory params:', params);
    return null;
  }

  const { state, city, district, slug } = params;
  const geoPath = `/br/${state}/${city}/${district}`;

  // geographic_path esta em locations, nao em business_data.
  // Resolver o location_id pelo owner core/location (SSOT): territorio
  // ausente = null, erro de leitura lanca (erro != nao existe) e chega
  // ao useQuery como estado de erro, nao como detalhe vazio.
  const locationData = await createLocationRepository().findByPath(geoPath);

  if (!locationData || locationData.geographic_path !== geoPath) {
    logger.warn('[GastronomyQueries] Location not found for path:', geoPath);
    return null;
  }


  const { data, error } = await gastronomyQueriesDb
    .from<BusinessRow>('business_data')
    .select(BUSINESS_WITH_ADDRESS_SELECT)
    .eq('status', PUBLIC_BUSINESS_STATUS)
    .in('business_role', [...PUBLIC_BUSINESS_ROLES])
    .eq('slug', slug)
    .eq('location_id', locationData.id)
    .maybeSingle();

  if (error) {
    throwQueryError('Error fetching business by territory slug', error);
  }
  if (!data) {
    return null;
  }

  return mapRecordToGastronomyBusiness(data);
}

/**
 * Listar negocios gastronomicos (paginado).
 * Com `is_open_now`, o filtro e aplicado sobre o conjunto inteiro
 * antes de cortar a pagina — pagina curta nunca finge fim da lista.
 */
export async function getGastronomyBusinessesList(params: {
  pageParam: number;
  pageSize: number;
  filters: GastronomyBusinessFilters;
}): Promise<PaginatedGastronomyBusinesses> {
  const { pageParam, pageSize, filters } = params;

  if (filters.is_open_now) {
    const records = await fetchBusinessDataRecords({ filters });
    const openBusinesses = applyOpenNowFilter(
      await hydrateRecords(records),
      filters,
    );
    const start = pageParam * pageSize;
    const businesses = openBusinesses.slice(start, start + pageSize);
    return {
      businesses,
      nextPage: start + pageSize < openBusinesses.length ? pageParam + 1 : null,
      totalCount: openBusinesses.length,
    };
  }

  const records = await fetchBusinessDataRecords({
    filters,
    pageParam,
    pageSize,
  });
  const businesses = await hydrateRecords(records);

  return {
    businesses,
    nextPage: records.length === pageSize ? pageParam + 1 : null,
    totalCount: businesses.length,
  };
}

/**
 * Buscar negocios por filtros (nao paginado)
 */
export async function getGastronomyBusinesses(
  filters: GastronomyBusinessFilters = {},
): Promise<GastronomyBusiness[]> {
  const records = await fetchBusinessDataRecords({ filters });
  return applyOpenNowFilter(await hydrateRecords(records), filters);
}

/**
 * Buscar negocios por IDs
 */
export async function getGastronomyBusinessesByIds(businessIds: string[]): Promise<GastronomyBusiness[]> {
  const validIds = businessIds.filter(isValidId);
  if (!validIds.length) {
    return [];
  }

  const records = await fetchBusinessDataRecords({ businessIds: validIds });
  return hydrateRecords(records);
}

/**
 * Verificar se negocio tem perfil gastronomico
 */
export async function hasGastronomyProfile(businessId: string): Promise<boolean> {
  const profile = await getGastronomyProfile(businessId);
  return profile !== null;
}
