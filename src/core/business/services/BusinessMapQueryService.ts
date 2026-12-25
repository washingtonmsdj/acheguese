import { BusinessUrlService } from "./BusinessUrlService";
import { applyTerritoryFilter } from "@/core/location";
import type { TerritoryFilter } from "@/core/location/types";
import { supabase } from "@/integrations/supabase";
import { PUBLIC_READ_LIMITS } from "@/shared/config/publicReadLimits";
import { logger } from "@/shared/utils/logger";
import { normalizeNearbyRating } from "@/core/nearby/utils/nearbyRating";
import {
  PUBLIC_BUSINESS_ROLES,
  PUBLIC_BUSINESS_STATUS,
} from "../constants/businessVisibility";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  lte(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  limit(count: number): TableClient<TRow>;
};

type BusinessMapDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const businessMapDb = supabase as unknown as BusinessMapDbClient;

export type BusinessGeoBounds = readonly [
  west: number,
  south: number,
  east: number,
  north: number,
];

export interface BusinessMapBoundsResult {
  businesses: BusinessMapEntity[];
  /** true quando havia mais linhas que o limite de leitura nos bounds */
  truncated: boolean;
}

export interface BusinessMapEntity {
  id: string;
  business_data_id: string;
  name: string;
  slug: string | null;
  latitude: number;
  longitude: number;
  rating: number;
  is_premium: boolean;
  is_verified: boolean;
  category: string | null;
  geographic_path: string;
  canonical_url: string;
}

type BusinessMapLocationRow = {
  geographic_path: string | null;
};

interface BusinessMapRow {
  id: string;
  profile_id: string;
  business_name: string;
  slug: string | null;
  latitude: number | null;
  longitude: number | null;
  rating: number | null;
  is_premium: boolean | null;
  is_verified: boolean | null;
  category: string | null;
  location_id: string | null;
  location: BusinessMapLocationRow | BusinessMapLocationRow[] | null;
  status: string;
}

function validateBounds(bounds: BusinessGeoBounds): void {
  // Território só provado em WGS84: bounds fora da faixa não são
  // "nenhuma empresa aqui" — são erro, e erro nunca vira vazio.
  if (!Array.isArray(bounds) || bounds.length !== 4) {
    throw new Error("BusinessMapQueryService requires proven WGS84 bounds");
  }
  const [west, south, east, north] = bounds;
  if (
    ![west, south, east, north].every(
      (value) => typeof value === "number" && Number.isFinite(value),
    ) ||
    west < -180 ||
    east > 180 ||
    south < -90 ||
    north > 90
  ) {
    throw new Error("BusinessMapQueryService requires proven WGS84 bounds");
  }
  if (west >= east || south >= north) {
    throw new Error("BusinessMapQueryService received inverted bounds");
  }
}

function isProvenWgs84Coordinate(
  latitude: unknown,
  longitude: unknown,
): latitude is number {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function normalizeLimit(value: number | undefined): number {
  if (!Number.isFinite(value) || value == null) return PUBLIC_READ_LIMITS.MAP_DEFAULT;
  return Math.max(1, Math.min(PUBLIC_READ_LIMITS.MAP_MAX, Math.trunc(value)));
}

function firstLocation(
  value: BusinessMapLocationRow | BusinessMapLocationRow[] | null,
): BusinessMapLocationRow | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

class BusinessMapQueryService {
  async getBusinessesByBounds(
    bounds: BusinessGeoBounds,
    options: { territoryFilter?: TerritoryFilter; limit?: number } = {},
  ): Promise<BusinessMapBoundsResult> {
    const { territoryFilter } = options;
    validateBounds(bounds);
    if (territoryFilter?.scope === "none") return { businesses: [], truncated: false };

    try {
      const [west, south, east, north] = bounds;
      const limit = normalizeLimit(options.limit);

      let query = businessMapDb
        .from<BusinessMapRow>("public_business_search")
        .select(
          "id, profile_id, business_name, slug, latitude, longitude, rating, is_premium, is_verified, category, location_id, status, location:locations!public_business_search_location_id_fkey(geographic_path)",
        )
        .eq("status", PUBLIC_BUSINESS_STATUS)
        .in("business_role", [...PUBLIC_BUSINESS_ROLES])
        .gte("longitude", west)
        .lte("longitude", east)
        .gte("latitude", south)
        .lte("latitude", north)
        .order("rating", { ascending: false });

      if (territoryFilter) {
        query = applyTerritoryFilter(query, territoryFilter);
      }

      // Sentinela limit+1: detectar truncamento sem contar a tabela.
      query = query.limit(limit + 1);

      const { data, error } = await query;
      if (error) throw error;
      if (!Array.isArray(data)) {
        throw new Error("BusinessMapQueryService received a non-array payload");
      }

      const rows = data;
      const truncated = rows.length > limit;
      const businesses = rows.slice(0, limit).flatMap((row) => {
        if (!isProvenWgs84Coordinate(row.latitude, row.longitude)) return [];

        const geographicPath = firstLocation(row.location)?.geographic_path ?? null;
        if (!row.slug || !geographicPath) return [];

        let canonicalUrl: string;
        try {
          canonicalUrl = BusinessUrlService.getPublicCanonicalUrl({
            id: row.profile_id,
            slug: row.slug,
            is_premium: Boolean(row.is_premium),
            geographic_path: geographicPath,
          });
        } catch {
          return [];
        }

        return [{
          id: row.profile_id,
          business_data_id: row.id,
          name: row.business_name,
          slug: row.slug,
          latitude: row.latitude,
          longitude: row.longitude,
          rating: normalizeNearbyRating(row.rating),
          is_premium: Boolean(row.is_premium),
          is_verified: Boolean(row.is_verified),
          category: row.category,
          geographic_path: geographicPath,
          canonical_url: canonicalUrl,
        }];
      });
      return { businesses, truncated };
    } catch (error) {
      // Erro não é área vazia: propaga para a camada exibir erro+retry.
      logger.error(
        "BusinessMapQueryService.getBusinessesByBounds",
        error as Error,
      );
      // Erro != territorio sem empresas: propaga (contrato erro != vazio);
      // vazio genuino segue [] e scope "none" segue [] sem consulta.
      throw error;
    }
  }
}

export const businessMapQueryService = new BusinessMapQueryService();
