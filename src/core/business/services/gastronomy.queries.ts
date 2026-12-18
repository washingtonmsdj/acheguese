/**
 * Gastronomy queries - core read model.
 *
 * Core contract for shared Gastronomy reads. Module runtime code keeps its
 * own public listing queries until the core/module boundary is consolidated.
 */
import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import { BusinessService } from './BusinessService';
import {
  PUBLIC_BUSINESS_ROLES,
  PUBLIC_BUSINESS_STATUS,
} from '../constants/businessVisibility';
import type { Business } from '../types';
import { applyTerritoryFilter } from '@/core/location/utils';
import type { TerritoryFilter } from '@/core/location/types';
import { resolveLocationDescendants } from '@/core/location/utils/resolveLocationDescendants';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { profileService } from '@/core/profiles/services/ProfileService';
import { sanitizeForILike } from '@/shared/utils/sqlSanitization';
import { fetchAllRows, fetchAllRowsInChunks } from '@/shared/utils/exhaustiveRead';
import {
  isValidId,
  isValidTerritoryParams,
} from '@/shared/validation';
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

// ============================================================
// HELPERS INTERNOS
// ============================================================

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
    logger.error('[GastronomyQueries] Error fetching profile by business_data.id:', error);
    return null;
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
    logger.error('[GastronomyQueries] Error fetching gastronomy profiles:', error);
    return [];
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

  try {
    return await resolveLocationDescendants(territoryFilter);
  } catch (error) {
    logger.error('[GastronomyQueries] Error resolving territory descendants:', error);
    return territoryFilter;
  }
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

  return {
    ...business,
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

  let effectiveBusinessIds = businessIds;
  if (!effectiveBusinessIds) {
    const { data: gastronomyProfiles, error: profileError } = await fetchAllRows(
      (from, to) =>
        buildProfilesQuery(filters, 'business_id')
          .order('business_id', { ascending: true })
          .range(from, to),
    );

    if (profileError) {
      logger.error('[GastronomyQueries] Error fetching gastronomy profiles:', profileError);
      return [];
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
      .select(`
      *,
      address:addresses!address_id(*),
      location:locations!location_id(*)
    `)
      .eq('status', PUBLIC_BUSINESS_STATUS)
      .in('id', chunk)
      .in('business_role', [...PUBLIC_BUSINESS_ROLES]);

    if (territoryFilter && territoryFilter.scope !== 'none') {
      query = applyTerritoryFilter(query, territoryFilter);
    }

    if (filters.search) {
      const sanitizedSearch = sanitizeForILike(filters.search);
      if (sanitizedSearch) {
        query = query.or(
          `business_name.ilike.%${sanitizedSearch}%,description.ilike.%${sanitizedSearch}%`,
        );
      }
    }

    return query
      .order('is_premium', { ascending: false })
      .order('rating', { ascending: false })
      .order('id', { ascending: true });
  };

  const isPaged = typeof pageParam === 'number' && typeof pageSize === 'number';
  if (isPaged && effectiveBusinessIds.length <= 100) {
    const { data, error } = await buildQuery(effectiveBusinessIds).range(
      pageParam * pageSize,
      (pageParam + 1) * pageSize - 1,
    );
    if (error) {
      logger.error('[GastronomyQueries] Error fetching business_data:', error);
      return [];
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
    logger.error('[GastronomyQueries] Error fetching business_data:', error);
    return [];
  }

  const sorted = [...(data || [])].sort((a, b) => {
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
 * Buscar perfil gastronomico por business_id
 */
export async function getGastronomyProfile(businessId: string): Promise<GastronomyProfile | null> {
  try {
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
  } catch (error) {
    logger.error('[GastronomyQueries] Unexpected error fetching profile:', error);
    return null;
  }
}

/**
 * Buscar negocio gastronomico por slug ou ID
 */
export async function getGastronomyBusiness(identifier: string): Promise<GastronomyBusiness | null> {
  try {
    const normalizedIdentifier = identifier.trim();

    if (!normalizedIdentifier) {
      logger.warn('[GastronomyQueries] Invalid identifier provided:', identifier);
      return null;
    }

    // Primeiro tentar por slug
    const { data: bySlug, error: slugError } = await gastronomyQueriesDb
      .from<BusinessRow>('business_data')
      .select(`
        *,
        address:addresses!address_id(*),
        location:locations!location_id(*)
      `)
      .eq('status', PUBLIC_BUSINESS_STATUS)
      .in('business_role', [...PUBLIC_BUSINESS_ROLES])
      .eq('slug', normalizedIdentifier)
      .maybeSingle();

    if (slugError) {
      logger.error('[GastronomyQueries] Error resolving business by slug:', slugError);
    }

    if (bySlug) {
      return mapRecordToGastronomyBusiness(bySlug);
    }

    // Se nao for ID valido, retornar null
    if (!isValidId(normalizedIdentifier)) {
      return null;
    }

    // Tentar por ID
    const { data: byId, error: idError } = await gastronomyQueriesDb
      .from<BusinessRow>('business_data')
      .select(`
        *,
        address:addresses!address_id(*),
        location:locations!location_id(*)
      `)
      .eq('status', PUBLIC_BUSINESS_STATUS)
      .in('business_role', [...PUBLIC_BUSINESS_ROLES])
      .eq('id', normalizedIdentifier)
      .maybeSingle();

    if (idError || !byId) {
      return null;
    }

    return mapRecordToGastronomyBusiness(byId);
  } catch (error) {
    logger.error('[GastronomyQueries] Unexpected error:', error);
    return null;
  }
}

/**
 * Buscar negocio gastronomico por slug territorial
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

  try {
    const { data, error } = await gastronomyQueriesDb
      .from<BusinessRow>('business_data')
      .select(`
        *,
        address:addresses!address_id(*),
        location:locations!location_id(*)
      `)
      .eq('status', PUBLIC_BUSINESS_STATUS)
      .in('business_role', [...PUBLIC_BUSINESS_ROLES])
      .eq('slug', slug)
      .eq('location_id', locationData.id)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return mapRecordToGastronomyBusiness(data);
  } catch (error) {
    logger.error('[GastronomyQueries] Error:', error);
    return null;
  }
}

/**
 * Listar negocios gastronomicos (paginado)
 */
export async function getGastronomyBusinessesList(params: {
  pageParam: number;
  pageSize: number;
  filters: GastronomyBusinessFilters;
}): Promise<PaginatedGastronomyBusinesses> {
  const { pageParam, pageSize, filters } = params;

  try {
    const records = await fetchBusinessDataRecords({
      filters,
      pageParam,
      pageSize,
    });

    if (!records.length) {
      return { businesses: [], nextPage: null, totalCount: 0 };
    }

    // Carregar todos os perfis gastronomicos de uma vez
    const businessIds = records.map((r) => r.id);
    const profiles = await fetchActiveGastronomyProfilesByBusinessIds(businessIds);

    const profilesMap = new Map(
      (profiles || []).map((profile) => [profile.business_id, profile]),
    );

    // Carregar todos os perfis de negocio
    const profileIds = records.map((r) => r.profile_id).filter(Boolean) as string[];
    const hydratedProfilesMap = await loadProfilesMap(profileIds);

    // Mapear para GastronomyBusiness
    const businesses = await Promise.all(
      records.map((record) =>
        mapRecordToGastronomyBusiness(record, {
          profilesMap: hydratedProfilesMap,
          gastronomyProfilesMap: profilesMap,
        }),
      ),
    );

    const validBusinesses = businesses.filter((b): b is GastronomyBusiness => b !== null);

    return {
      businesses: validBusinesses,
      nextPage: validBusinesses.length === pageSize ? pageParam + 1 : null,
      totalCount: validBusinesses.length,
    };
  } catch (error) {
    logger.error('[GastronomyQueries] Error fetching list:', error);
    return { businesses: [], nextPage: null, totalCount: 0 };
  }
}

/**
 * Buscar negocios por filtros (nao paginado)
 */
export async function getGastronomyBusinesses(
  filters: GastronomyBusinessFilters = {},
): Promise<GastronomyBusiness[]> {
  try {
    const records = await fetchBusinessDataRecords({ filters });

    if (!records.length) {
      return [];
    }

    const businessIds = records.map((r) => r.id);
    const profiles = await fetchActiveGastronomyProfilesByBusinessIds(businessIds);

    const profilesMap = new Map(
      (profiles || []).map((profile) => [profile.business_id, profile]),
    );

    const profileIds = records.map((r) => r.profile_id).filter(Boolean) as string[];
    const hydratedProfilesMap = await loadProfilesMap(profileIds);

    const businesses = await Promise.all(
      records.map((record) =>
        mapRecordToGastronomyBusiness(record, {
          profilesMap: hydratedProfilesMap,
          gastronomyProfilesMap: profilesMap,
        }),
      ),
    );

    return businesses.filter((b): b is GastronomyBusiness => b !== null);
  } catch (error) {
    logger.error('[GastronomyQueries] Error:', error);
    return [];
  }
}

/**
 * Buscar negocios por IDs
 */
export async function getGastronomyBusinessesByIds(businessIds: string[]): Promise<GastronomyBusiness[]> {
  if (!businessIds.length) {
    return [];
  }

  try {
    const validIds = businessIds.filter(isValidId);
    if (!validIds.length) {
      return [];
    }

    const records = await fetchBusinessDataRecords({ businessIds: validIds });

    if (!records.length) {
      return [];
    }

    const resultBusinessIds = records.map((r) => r.id);
    const profiles = await fetchActiveGastronomyProfilesByBusinessIds(resultBusinessIds);

    const profilesMap = new Map(
      (profiles || []).map((profile) => [profile.business_id, profile]),
    );

    const profileIds = records.map((r) => r.profile_id).filter(Boolean) as string[];
    const hydratedProfilesMap = await loadProfilesMap(profileIds);

    const businesses = await Promise.all(
      records.map((record) =>
        mapRecordToGastronomyBusiness(record, {
          profilesMap: hydratedProfilesMap,
          gastronomyProfilesMap: profilesMap,
        }),
      ),
    );

    return businesses.filter((b): b is GastronomyBusiness => b !== null);
  } catch (error) {
    logger.error('[GastronomyQueries] Error:', error);
    return [];
  }
}

/**
 * Verificar se negocio tem perfil gastronomico
 */
export async function hasGastronomyProfile(businessId: string): Promise<boolean> {
  const profile = await getGastronomyProfile(businessId);
  return profile !== null;
}
