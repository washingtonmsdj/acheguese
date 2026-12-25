/**
 * TouristPointQueryService
 *
 * Canonical read owner for tourist_points.
 * Keeps all read logic in core and avoids parallel query services.
 */

import { supabase } from '@/integrations/supabase';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { LocationType, type TerritoryFilter } from '@/core/location/types';
import type { TouristPoint } from '../types';

const SELECT_PUBLIC = `
  id,
  location_id,
  address_id,
  slug,
  title,
  summary,
  description,
  category,
  rating,
  total_reviews,
  accessibility,
  accessibility_level,
  neighborhood,
  address_text,
  price_type,
  price_text,
  opening_hours,
  accessibility_notes,
  official_url,
  is_featured,
  status,
  published_at,
  created_at,
  updated_at,
  created_by,
  updated_by,
  location:locations!location_id(id, name, full_name, geographic_path, type),
  address:addresses!address_id(latitude, longitude),
  media:tourist_point_media(id, url, alt_text, is_cover, display_order)
`;

export interface TouristPointQueryFilters {
  location_ids: string[];
  is_featured?: boolean;
  limit?: number;
  offset?: number;
}

export class TouristPointQueryService {
  static async resolveLocationIdsFromFilter(filter: TerritoryFilter): Promise<string[]> {
    if (filter.scope === 'location') {
      return this.expandLocationIds(filter.location_id);
    }

    if (filter.scope === 'group') {
      return filter.location_ids;
    }

    return [];
  }

  /**
   * Expansao territorial delega `locations` ao owner core/location (SSOT):
   * findById + findActiveChildren paginado completo (filhos sem paginacao
   * truncavam >1000) e erro de leitura lanca, em vez de virar expansao
   * parcial silenciosa. Semantica preservada: ausente/distrito/bairro/
   * outro tipo = [id]; cidade prefere bairros ativos e so cai p/ distritos
   * ativos quando nao ha bairro ativo.
   */
  static async expandLocationIds(locationId: string): Promise<string[]> {
    const repo = createLocationRepository();
    if (!repo.findActiveChildren) {
      throw new Error(
        'Repositorio de locations sem findActiveChildren: nao expandir territorio de pontos turisticos fora do owner core/location.',
      );
    }
    const findActiveChildren = repo.findActiveChildren.bind(repo);

    const location = await repo.findById(locationId);
    if (!location || location.id !== locationId) return [locationId];
    if (location.type !== LocationType.CITY) return [locationId];

    const neighborhoods = await findActiveChildren(
      locationId,
      LocationType.NEIGHBORHOOD,
    );
    if (neighborhoods.length > 0) {
      return [...new Set([locationId, ...neighborhoods.map((child) => child.id)])];
    }

    const districts = await findActiveChildren(locationId, LocationType.DISTRICT);
    if (districts.length > 0) {
      return [...new Set([locationId, ...districts.map((child) => child.id)])];
    }

    return [locationId];
  }

  static async listPublished(filters: TouristPointQueryFilters): Promise<TouristPoint[]> {
    if (!filters.location_ids.length) return [];

    try {
      let query = supabase
        .from('tourist_points')
        .select(SELECT_PUBLIC)
        .in('location_id', filters.location_ids)
        .eq('status', 'published')
        .order('is_featured', { ascending: false })
        .order('published_at', { ascending: false })
        .order('created_at', { ascending: false });

      if (filters.is_featured !== undefined) {
        query = query.eq('is_featured', filters.is_featured);
      }

      if (filters.limit) {
        query = query.limit(filters.limit);
      }

      if (filters.offset) {
        query = query.range(filters.offset, filters.offset + (filters.limit ?? 20) - 1);
      }

      const { data, error } = await query;
      if (error || !data) return [];
      return data as unknown as TouristPoint[];
    } catch {
      return [];
    }
  }

  static async getPublishedBySlug(locationId: string, slug: string): Promise<TouristPoint | null> {
    // Fora do try: erro de expansao territorial lanca (erro != ponto
    // inexistente/null); chamadores ja tratam rejeicao/query em erro.
    const locationIds = await this.expandLocationIds(locationId);
    try {

      const { data, error } = await supabase
        .from('tourist_points')
        .select(SELECT_PUBLIC)
        .in('location_id', locationIds)
        .eq('slug', slug)
        .eq('status', 'published')
        .maybeSingle();

      if (error || !data) return null;
      return data as unknown as TouristPoint;
    } catch {
      return null;
    }
  }

  static async countPublished(locationIds: string[]): Promise<number> {
    if (!locationIds.length) return 0;

    try {
      const { count, error } = await supabase
        .from('tourist_points')
        .select('*', { count: 'exact', head: true })
        .in('location_id', locationIds)
        .eq('status', 'published');

      if (error) return 0;
      return count ?? 0;
    } catch {
      return 0;
    }
  }

  static async listAdmin(filters: TouristPointQueryFilters): Promise<TouristPoint[]> {
    try {
      let query = supabase
        .from('tourist_points')
        .select(SELECT_PUBLIC)
        .order('updated_at', { ascending: false });

      if (filters.location_ids.length > 0) {
        query = query.in('location_id', filters.location_ids);
      }

      if (filters.limit) {
        query = query.limit(filters.limit);
      }

      if (filters.offset) {
        query = query.range(filters.offset, filters.offset + (filters.limit ?? 20) - 1);
      }

      const { data, error } = await query;
      if (error || !data) return [];
      return data as unknown as TouristPoint[];
    } catch {
      return [];
    }
  }

  static async getById(id: string): Promise<TouristPoint | null> {
    try {
      const { data, error } = await supabase
        .from('tourist_points')
        .select(SELECT_PUBLIC)
        .eq('id', id)
        .maybeSingle();

      if (error || !data) return null;
      return data as unknown as TouristPoint;
    } catch {
      return null;
    }
  }

  /**
   * Leitura strict: erro propaga (erro != inexistente); `null` somente
   * quando a consulta responde sem linha. Para julgamentos de
   * elegibilidade, onde afirmar "não público" sem ter lido é falso.
   */
  static async getByIdStrict(id: string): Promise<TouristPoint | null> {
    const { data, error } = await supabase
      .from('tourist_points')
      .select(SELECT_PUBLIC)
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return (data as unknown as TouristPoint | null) ?? null;
  }
}

