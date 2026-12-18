/**
 * Landing Queries - SSOT
 *
 * Funcoes de leitura para landing pages nacionais e estaduais.
 * Leitura de grupos territoriais pertence a territorialLanding.queries.ts.
 * Leitura de `locations` pertence ao owner core/location: este modulo
 * delega ao repositorio (projecao enxuta, paginacao completa, erro lanca)
 * e nunca le a tabela direto - ratchet em validate-territory-ssot.ts.
 */
import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import {
  isTerritoryVisibleInLanding,
  type TerritoryVisibilityMetadata,
} from '@/core/routing/utils/territoryVisibility';
import { BusinessService } from '@/core/business/services/BusinessService';
import {
  compareNearbyRating,
  normalizeNearbyRating,
} from '@/core/nearby/utils/nearbyRating';
import { RoleService } from '@/core/authorization/services/RoleService';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { LocationType, type Location } from '@/core/location/types';
import type {
  CountryData,
  StateData,
  CityData,
  PlatformStats,
  VerifiedBusiness,
  NationalBusiness,
  NationalService,
  NationalClassified,
  NationalStats,
} from './types';
import type { Json } from '@/integrations/supabase';

type ErrorLike = {
  message?: string | null;
};

type LandingQueryPayload<TRow> = {
  count?: number | null;
  data: TRow[] | null;
  error: ErrorLike | null;
};

type LandingQuery<TRow> = PromiseLike<LandingQueryPayload<TRow>> & {
  eq(column: string, value: unknown): LandingQuery<TRow>;
  limit(value: number): LandingQuery<TRow>;
  not(column: string, operator: string, value: unknown): LandingQuery<TRow>;
  order(column: string, options?: { ascending?: boolean }): LandingQuery<TRow>;
  select(columns?: string, options?: { count?: 'exact'; head?: boolean }): LandingQuery<TRow>;
};

type LandingDbClient = {
  from<TRow>(table: string): LandingQuery<TRow>;
};

const landingDb = supabase as unknown as LandingDbClient;

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asTerritoryVisibilityMetadata(
  value: unknown,
): TerritoryVisibilityMetadata | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as TerritoryVisibilityMetadata;
}

function getLogoUrlFromJson(value: Json | null | undefined): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = (value as { logo_url?: unknown }).logo_url;
  return typeof candidate === 'string' ? candidate : null;
}

async function countPublicServices(): Promise<number> {
  const { count, error } = await landingDb
    .from<{ id: string }>('professional_data')
    .select('id', { count: 'exact', head: true })
    .eq('is_accepting_clients', true)
    .eq('visibility', 'public_listed');
  // Erro != zero: contagem que falhou nao vira estatistica zerada.
  if (error) throw error;
  if (typeof count !== 'number') {
    throw new Error('landing.queries.countPublicServices returned no count.');
  }
  return count;
}

function locationRepository() {
  const repo = createLocationRepository();
  if (
    !repo.findActiveByTypes ||
    !repo.findByIds ||
    !repo.findActiveChildren ||
    !repo.countActiveByType ||
    !repo.countActiveChildrenByParent
  ) {
    throw new Error('Location repository does not expose the landing read contract.');
  }
  return repo as Required<
    Pick<
      typeof repo,
      | 'findByPath'
      | 'findActiveByTypes'
      | 'findByIds'
      | 'findActiveChildren'
      | 'countActiveByType'
      | 'countActiveChildrenByParent'
    >
  >;
}

function isVisible(location: Location): boolean {
  return isTerritoryVisibleInLanding(
    asTerritoryVisibilityMetadata(location.metadata),
  );
}

function byNameThenId(a: Location, b: Location): number {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/** Buscar dados de um pais. Ausente/tipo errado = null; erro de leitura lanca. */
export async function getCountryData(countryCode: string): Promise<CountryData | null> {
  const country = await locationRepository().findByPath(`/${countryCode}`);
  if (!country || country.type !== LocationType.COUNTRY) return null;
  return {
    id: country.id,
    name: country.name,
    full_name: country.full_name || country.name,
    slug: country.slug,
    type: 'country',
    geographic_path: country.geographic_path,
  };
}

/** Buscar estados ativos de um pais (paginado no owner, sem truncar). */
export async function getActiveStates(countryCode: string): Promise<StateData[]> {
  const repo = locationRepository();
  const prefix = `/${countryCode}/`;
  const activeStates = (await repo.findActiveByTypes([LocationType.STATE]))
    .filter((state) => state.geographic_path.startsWith(prefix) && isVisible(state))
    .sort(byNameThenId);

  const cityCounts = await repo.countActiveChildrenByParent(
    activeStates.map((state) => state.id),
    LocationType.CITY,
  );

  const statesWithCounts: StateData[] = activeStates.map((state) => ({
    id: state.id,
    name: state.name,
    full_name: state.full_name || state.name,
    slug: state.slug,
    type: 'state',
    geographic_path: state.geographic_path,
    metadata: asRecord(state.metadata),
    status: state.status,
    city_count: cityCounts.get(state.id) ?? 0,
  }));

  logger.info('landing.queries.getActiveStates', {
    country: countryCode,
    count: statesWithCounts.length,
  });
  return statesWithCounts;
}

/** Buscar estado por slug. Ausente/tipo errado = null; erro de leitura lanca (erro != nao existe). */
export async function getStateData(countryCode: string, stateSlug: string): Promise<StateData | null> {
  const state = await locationRepository().findByPath(`/${countryCode}/${stateSlug}`);
  if (!state || state.type !== LocationType.STATE) return null;
  return {
    id: state.id,
    name: state.name,
    full_name: state.full_name || state.name,
    slug: state.slug,
    type: 'state',
    geographic_path: state.geographic_path,
    metadata: asRecord(state.metadata),
    status: state.status,
    city_count: 0,
  };
}

/** Buscar cidades ativas de um estado (paginado no owner; erro lanca, nao vira []). */
export async function getActiveCitiesByState(stateId: string): Promise<CityData[]> {
  const repo = locationRepository();
  const activeCities = (await repo.findActiveChildren(stateId, LocationType.CITY))
    .filter(isVisible)
    .sort(byNameThenId);

  const districtCounts = await repo.countActiveChildrenByParent(
    activeCities.map((city) => city.id),
    LocationType.DISTRICT,
  );

  return activeCities.map((city) => ({
    id: city.id,
    name: city.name,
    full_name: city.full_name || city.name,
    slug: city.slug,
    type: 'city' as const,
    geographic_path: city.geographic_path,
    parent_id: city.parent_id || '',
    district_count: districtCounts.get(city.id) ?? 0,
    metadata: asRecord(city.metadata),
  }));
}

/** Buscar cidades ativas do pais (paginado no owner: nao trunca >1000). */
export async function getActiveCities(): Promise<CityData[]> {
  const repo = locationRepository();
  const activeCities = (await repo.findActiveByTypes([LocationType.CITY]))
    .filter(isVisible)
    .sort(byNameThenId);

  const parents = await repo.findByIds([
    ...new Set(
      activeCities.map((city) => city.parent_id).filter((id): id is string => Boolean(id)),
    ),
  ]);
  const parentNameById = new Map(parents.map((parent) => [parent.id, parent.name]));

  const cities: CityData[] = activeCities.map((city) => ({
    id: city.id,
    name: city.name,
    full_name: city.full_name || city.name,
    slug: city.slug,
    type: 'city' as const,
    geographic_path: city.geographic_path,
    parent_id: city.parent_id || '',
    parent_name: city.parent_id ? parentNameById.get(city.parent_id) : undefined,
  }));

  logger.info('landing.queries.getActiveCities', { count: cities.length });
  return cities;
}

/** Buscar estatisticas da plataforma. Erro de contagem lanca (erro != zeros). */
export async function getPlatformStats(): Promise<PlatformStats> {
  const repo = locationRepository();
  const [cities, districts, businesses, services] = await Promise.all([
    repo.countActiveByType(LocationType.CITY),
    repo.countActiveByType(LocationType.DISTRICT),
    BusinessService.getTotalBusinessesCount(),
    countPublicServices(),
  ]);

  const stats = { cities, districts, businesses, services };
  logger.info('landing.queries.getPlatformStats', stats);
  return stats;
}

/** Buscar empresas verificadas. */
export async function getVerifiedBusinesses(limit: number = 6): Promise<VerifiedBusiness[]> {
  try {
    const businesses = await BusinessService.getBusinesses({});
    return businesses
      .filter((business) => business.is_verified || business.is_premium)
      .sort((a, b) => {
        if (a.is_premium !== b.is_premium) return a.is_premium ? -1 : 1;
        return compareNearbyRating(a.rating, b.rating);
      })
      .slice(0, limit)
      .map((business) => ({
        id: business.id,
        name: business.name,
        slug: business.slug || '',
        category: business.category || '',
        logo_url: business.logo_url || undefined,
        is_verified: business.is_verified || false,
        is_premium: business.is_premium || false,
        rating: normalizeNearbyRating(business.rating),
        city_name: business.business_city || undefined,
        geographic_path: business.geographic_path || '',
      }));
  } catch (error) {
    // Erro != vazio (onda 21): quem chama decide o estado de erro;
    // [] aqui fazia outage parecer "nenhuma empresa verificada".
    logger.error('landing.queries.getVerifiedBusinesses', error);
    throw error;
  }
}

/** Verificar se usuario tem role de admin. */
export async function checkAdminRole(userId: string): Promise<boolean> {
  try {
    const isAdmin = await RoleService.isAdmin(userId);
    logger.info('landing.queries.checkAdminRole', { userId, isAdmin });
    return isAdmin;
  } catch (error) {
    logger.error('landing.queries.checkAdminRole', error);
    return false;
  }
}

/** Buscar empresas nacionais em destaque. */
export async function getNationalBusinesses(limit: number = 6): Promise<NationalBusiness[]> {
  try {
    const { data, error } = await supabase
      .from('business_data')
      .select('profile_id, business_name, category, metadata, rating, is_premium, is_verified, slug, location:locations!location_id(geographic_path, name)')
      .eq('status', 'active')
      .not('location_id', 'is', null)
      .order('is_premium', { ascending: false })
      .order('rating', { ascending: false })
      .limit(limit);

    if (error) {
      logger.error('landing.queries.getNationalBusinesses', error);
      throw error;
    }

    return ((data || []) as Array<{
      profile_id: string;
      business_name: string | null;
      category: string | null;
      metadata?: Json | null;
      rating: number | null;
      is_premium: boolean | null;
      is_verified: boolean | null;
      slug: string | null;
      location?: { geographic_path?: string | null; name?: string | null } | null;
    }>).map((business) => ({
      id: business.profile_id,
      name: business.business_name ?? '',
      category: business.category ?? '',
      logo_url: getLogoUrlFromJson(business.metadata),
      rating: normalizeNearbyRating(business.rating),
      is_premium: business.is_premium ?? false,
      is_verified: business.is_verified ?? false,
      slug: business.slug,
      geographic_path: business.location?.geographic_path,
      city_name: business.location?.name,
    }));
  } catch (error) {
    logger.error('landing.queries.getNationalBusinesses', error);
    throw error;
  }
}

/** Buscar servicos nacionais em destaque. */
export async function getNationalServices(limit: number = 6): Promise<NationalService[]> {
  try {
    const { data, error } = await landingDb
      .from<{
        id: string;
        professional_name: string | null;
        service_category: string | null;
        metadata?: Json | null;
        rating: number | null;
        is_verified: boolean | null;
        price_range: string | null;
        location?: { name?: string | null } | null;
      }>('professional_data')
      .select('id, professional_name, service_category, metadata, rating, is_verified, price_range, location:locations!location_id(name)')
      .eq('is_accepting_clients', true)
      .eq('visibility', 'public_listed')
      .not('location_id', 'is', null)
      .order('is_verified', { ascending: false })
      .order('rating', { ascending: false })
      .limit(limit);

    if (error) {
      logger.error('landing.queries.getNationalServices', error);
      return [];
    }

    return ((data || []) as Array<{
      id: string;
      professional_name: string | null;
      service_category: string | null;
      metadata?: Json | null;
      rating: number | null;
      is_verified: boolean | null;
      price_range: string | null;
      location?: { name?: string | null } | null;
    }>).map((service) => ({
      id: service.id,
      name: service.professional_name ?? '',
      category: service.service_category ?? '',
      logo_url: getLogoUrlFromJson(service.metadata),
      rating: normalizeNearbyRating(service.rating),
      is_verified: service.is_verified ?? false,
      price_range: service.price_range ?? 'A combinar',
      city_name: service.location?.name,
    }));
  } catch (error) {
    logger.error('landing.queries.getNationalServices', error);
    return [];
  }
}

/** Buscar classificados nacionais em destaque. */
export async function getNationalClassifieds(limit: number = 6): Promise<NationalClassified[]> {
  try {
    const { getRecentClassifieds } = await import('@/core/classifieds/services');
    const classifieds = await getRecentClassifieds(limit);

    return (classifieds as Array<{
      id: string;
      title?: string | null;
      titulo?: string | null;
      category?: string | null;
      price?: number | null;
      photos?: string[] | null;
      created_at?: string | null;
      public_id?: string | null;
      slug?: string | null;
      geographic_path?: string | null;
      category_slug?: string | null;
      subcategory_slug?: string | null;
    }>).map((classified) => ({
      id: classified.id,
      titulo: classified.title ?? classified.titulo ?? 'Classificado',
      category: classified.category ?? '',
      price: classified.price ?? 0,
      photos: classified.photos ?? [],
      created_at: classified.created_at ?? '',
      public_id: classified.public_id,
      slug: classified.slug,
      geographic_path: classified.geographic_path,
      category_slug: classified.category_slug,
      subcategory_slug: classified.subcategory_slug,
    }));
  } catch (error) {
    logger.error('landing.queries.getNationalClassifieds', error);
    return [];
  }
}

/** Buscar estatisticas nacionais. Erro de contagem lanca (erro != zeros). */
export async function getNationalStats(): Promise<NationalStats> {
  const { getTotalClassifiedsCount } = await import('@/core/classifieds/services');
  const repo = locationRepository();

  const [businesses, classifieds, cities, districts, services] = await Promise.all([
    BusinessService.getTotalBusinessesCount(),
    getTotalClassifiedsCount(),
    repo.countActiveByType(LocationType.CITY),
    repo.countActiveByType(LocationType.DISTRICT),
    countPublicServices(),
  ]);

  const stats = { businesses, services, classifieds, cities, districts };
  logger.info('landing.queries.getNationalStats', stats);
  return stats;
}
