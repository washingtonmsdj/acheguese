import { CoverageStatus, CoverageType } from "@/core/coverage";
import type { ServiceArea } from "@/core/service-areas/services/ServiceAreasService";
import {
  DEV_BYPASS_DRIVER_PROFILE_ID,
  DEV_BYPASS_MOTOBOY_PROFILE_ID,
} from "@/core/session/dev/devAuthBypass";

/**
 * DEV-ONLY service-area fixtures for the driver/motoboy availability pages
 * (onda-pc-1, frente dev-disponibilidade — extension of the dev-bypass
 * packages).
 *
 * The availability layout (`DriverAvailabilityLayout`) reads the driver's
 * coverage through `useServiceAreas(profileId)` ->
 * `serviceAreasService.getServiceAreas`, which resolves the coverage SSOT
 * (public.service_areas + location repository) in Supabase. The two stub
 * personas have no rows there, so — only while the dev gate is active and
 * only for the two stub profile ids — the hook returns these fixtures
 * instead (see `useServiceAreas`). Outside that combination, nothing in
 * this module is ever read.
 *
 * Fixtures are typed on the real read DTO (`ServiceArea`, the exact shape
 * `mapCoverageArea` produces in production) and are coherent with the
 * personas of devDriverMocks / devMotoboyMocks:
 *  - Motorista (Carlos Menezes, base Nordeste de Amaralina): the primary
 *    area is his home neighborhood (district coverage -> the layout shows
 *    "Cobertura territorial"), plus the adjacent neighborhoods he works
 *    in. One deliberately INACTIVE area (Itapuã) exercises the layout's
 *    `is_active` filter: the summary counts only the 4 active ones.
 *  - Motoboy: same home base, but his primary area is a RADIUS coverage
 *    (8 km around Nordeste de Amaralina -> the layout shows "8 km de
 *    raio"), plus the district areas his delivery history comes from
 *    (Amaralina, Rio Vermelho, Barra, Pituba) — 5 active areas.
 * All names are real Salvador neighborhoods; ids are invented dev ids.
 */

const DEV_DRIVER_ENTITY_ID = "00000000-0000-4000-8000-000000000012";
const DEV_MOTOBOY_ENTITY_ID = "00000000-0000-4000-8000-000000000013";
const DEV_AREA_CREATED_AT = "2026-01-05T12:00:00.000Z";

function devArea(spec: {
  id: string;
  profileId: string;
  entityId: string;
  locationId: string;
  locationName: string;
  coverageType: CoverageType;
  radiusKm: number | null;
  isPrimary: boolean;
  status: CoverageStatus;
}): ServiceArea {
  return {
    id: spec.id,
    profile_id: spec.profileId,
    entity_type: "mobility_driver",
    entity_id: spec.entityId,
    coverage_type: spec.coverageType,
    location_id: spec.locationId,
    location_name: spec.locationName,
    location_full_name: `${spec.locationName}, Salvador - BA`,
    location_type: "neighborhood",
    city_name: "Salvador",
    locality_name: spec.locationName,
    radius_km: spec.radiusKm,
    is_primary: spec.isPrimary,
    status: spec.status,
    is_active: spec.status === CoverageStatus.ACTIVE,
    created_at: DEV_AREA_CREATED_AT,
    updated_at: DEV_AREA_CREATED_AT,
  };
}

export function buildDevServiceAreas(profileId: string): ServiceArea[] {
  if (profileId === DEV_BYPASS_DRIVER_PROFILE_ID) {
    return [
      devArea({
        id: "dev-area-motorista-1",
        profileId,
        entityId: DEV_DRIVER_ENTITY_ID,
        locationId: "dev-location-nordeste-de-amaralina",
        locationName: "Nordeste de Amaralina",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: true,
        status: CoverageStatus.ACTIVE,
      }),
      devArea({
        id: "dev-area-motorista-2",
        profileId,
        entityId: DEV_DRIVER_ENTITY_ID,
        locationId: "dev-location-amaralina",
        locationName: "Amaralina",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.ACTIVE,
      }),
      devArea({
        id: "dev-area-motorista-3",
        profileId,
        entityId: DEV_DRIVER_ENTITY_ID,
        locationId: "dev-location-rio-vermelho",
        locationName: "Rio Vermelho",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.ACTIVE,
      }),
      devArea({
        id: "dev-area-motorista-4",
        profileId,
        entityId: DEV_DRIVER_ENTITY_ID,
        locationId: "dev-location-santa-cruz",
        locationName: "Santa Cruz",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.ACTIVE,
      }),
      // Inactive on purpose: the availability layout filters on
      // `is_active`, so this area must NOT enter the active count (4)
      // nor the primary pick.
      devArea({
        id: "dev-area-motorista-5",
        profileId,
        entityId: DEV_DRIVER_ENTITY_ID,
        locationId: "dev-location-itapua",
        locationName: "Itapuã",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.INACTIVE,
      }),
    ];
  }

  if (profileId === DEV_BYPASS_MOTOBOY_PROFILE_ID) {
    return [
      devArea({
        id: "dev-area-motoboy-1",
        profileId,
        entityId: DEV_MOTOBOY_ENTITY_ID,
        locationId: "dev-location-nordeste-de-amaralina",
        locationName: "Nordeste de Amaralina",
        coverageType: CoverageType.RADIUS,
        radiusKm: 8,
        isPrimary: true,
        status: CoverageStatus.ACTIVE,
      }),
      devArea({
        id: "dev-area-motoboy-2",
        profileId,
        entityId: DEV_MOTOBOY_ENTITY_ID,
        locationId: "dev-location-amaralina",
        locationName: "Amaralina",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.ACTIVE,
      }),
      devArea({
        id: "dev-area-motoboy-3",
        profileId,
        entityId: DEV_MOTOBOY_ENTITY_ID,
        locationId: "dev-location-rio-vermelho",
        locationName: "Rio Vermelho",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.ACTIVE,
      }),
      devArea({
        id: "dev-area-motoboy-4",
        profileId,
        entityId: DEV_MOTOBOY_ENTITY_ID,
        locationId: "dev-location-barra",
        locationName: "Barra",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.ACTIVE,
      }),
      devArea({
        id: "dev-area-motoboy-5",
        profileId,
        entityId: DEV_MOTOBOY_ENTITY_ID,
        locationId: "dev-location-pituba",
        locationName: "Pituba",
        coverageType: CoverageType.DISTRICT,
        radiusKm: null,
        isPrimary: false,
        status: CoverageStatus.ACTIVE,
      }),
    ];
  }

  return [];
}
