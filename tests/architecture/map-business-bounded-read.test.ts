import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8');
}

describe('business map bounded read', () => {
  const mapAdapter = readProjectFile(
    'src/core/maps/services/MapBusinessLayerRuntimeService.ts',
  );
  const businessService = readProjectFile(
    'src/core/business/services/BusinessMapQueryService.ts',
  );
  const businessMapProvider = readProjectFile(
    'src/core/maps/providers/businessMapLayerProvider.ts',
  );
  const mapPage = readProjectFile(
    'src/core/maps/pages/MapaPageV4.tsx',
  );
  const migration = readProjectFile(
    'supabase/migrations/20260920094738_index_public_business_map_bounds_g154.sql',
  );
  const addressProjectionMigration = readProjectFile(
    'supabase/migrations/20261113090000_project_business_search_coordinates_from_address.sql',
  );
  const addressResolution = readProjectFile(
    'src/core/business/services/business.address-resolution.ts',
  );

  it('filters viewport and territory in the database-backed public read model', () => {
    expect(businessService).toContain('.from<BusinessMapRow>("public_business_search")');
    expect(businessService).toContain('.gte("longitude", west)');
    expect(businessService).toContain('.lte("longitude", east)');
    expect(businessService).toContain('.gte("latitude", south)');
    expect(businessService).toContain('.lte("latitude", north)');
    expect(businessService).toContain('applyTerritoryFilter(query, territoryFilter)');
    expect(businessService).toContain('public_business_search_location_id_fkey');
    expect(businessService).toContain('BusinessUrlService.getPublicCanonicalUrl');
    expect(businessService).toContain('canonical_url: canonicalUrl');
    expect(businessService).not.toContain('isInsideBounds');

    expect(mapAdapter).toContain('businessMapQueryService.getBusinessesByBounds');
    expect(mapAdapter).not.toContain('public_business_search');
    expect(mapAdapter).not.toContain('@integrations/supabase');
    expect(mapAdapter).not.toContain('applyTerritoryFilter');
  });

  it('keeps the Business layer provider on the bounded Business map boundary', () => {
    expect(businessMapProvider).toContain(
      'mapBusinessLayerRuntimeService.getBusinessesByBounds(bounds',
    );
    expect(businessMapProvider).not.toContain('BusinessService.getBusinesses(');
    expect(mapPage).not.toContain('mapBusinessLayerRuntimeService');
    expect(mapPage).not.toContain('makeBusinessFetcher');
  });

  it('bounds result cardinality and rejects the retired businesses spatial table', () => {
    expect(businessService).toContain('PUBLIC_READ_LIMITS.MAP_MAX');
    // Sentinela limit+1 detecta truncamento sem contar a tabela.
    expect(businessService).toContain('.limit(limit + 1)');
    expect(businessService).not.toContain('from<BusinessMapRow>("businesses")');
  });

  it('indexes rectangular and radius searches on the canonical public read model', () => {
    expect(migration).toContain('ON public.public_business_search (latitude)');
    expect(migration).toContain('ON public.public_business_search (longitude)');
    expect(migration).toContain('public_business_search_geography_idx');
    expect(migration).toContain('USING gist');
    expect(migration).not.toContain('ON public.businesses');
  });

  it('projects physical map coordinates only from canonical Address', () => {
    expect(addressProjectionMigration).toContain(
      'SELECT a.latitude, a.longitude',
    );
    expect(addressProjectionMigration).toContain(
      'FROM public.addresses AS a',
    );
    expect(addressProjectionMigration).toContain(
      'sync_public_business_search_address_coordinates',
    );
    expect(addressProjectionMigration).toContain(
      'AFTER INSERT OR UPDATE ON public.addresses',
    );
    expect(addressProjectionMigration).toContain(
      'BEFORE DELETE ON public.addresses',
    );
    expect(addressProjectionMigration).not.toContain(
      'NEW.latitude,\n    NEW.longitude',
    );

    expect(addressResolution).toContain(
      'locationGeocodingService.geocode',
    );
    expect(addressResolution).toContain(
      'BUSINESS_ADDRESS_MIN_GEOCODING_CONFIDENCE = 0.7',
    );
    expect(addressResolution).not.toContain('canonical_lat');
    expect(addressResolution).not.toContain('canonical_lng');
    expect(addressResolution).not.toContain('location_center_fallback');
  });
});
