/**
 * useUserTerritory
 *
 * Returns the user's "home" district and city using canonical UUIDs from
 * locations, never by plain string matching.
 *
 * Source of truth: user_residences.location_id (FK -> locations.id).
 * This keeps users stable even when territorial names are renamed.
 */

import { useMemo } from "react";
import { isValidSlug } from "@/shared/validation/validators/common.validators";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/core/auth/hooks/useAuth";
import {
  LocationStatus,
  LocationType,
  type Location,
} from "@/core/location/types";
import { profileService } from "@/core/profiles/services/ProfileService";
import { createLocationRepository } from "../repositories/createLocationRepository";
import { residenceService } from "@/core/residence/services/ResidenceService";
import { getStateByCode } from "../data/brazilianStates";

interface ProfileTerritorySnapshot {
  location_id: string | null;
  neighborhood: string | null;
}

interface ResolvedTerritorySnapshot {
  district: {
    id: string;
    name: string;
    slug: string;
  } | null;
  city: {
    id: string;
    name: string;
    slug: string;
  } | null;
  state: {
    id: string;
    slug: string;
  } | null;
}

export interface UserTerritory {
  /** User district */
  homeDistrict: { id: string; name: string; path: string } | null;
  /** User city */
  homeCity: { id: string; name: string; path: string } | null;
  /** Whether the user has any resolved home territory */
  hasHome: boolean;
  /** Query loading state */
  loading: boolean;
  /**
   * True when reading the residence/profile/territory failed.
   * Erro não é vazio: `hasHome=false` com `error=true` não significa
   * "usuário sem endereço", significa "não foi possível saber".
   */
  error: boolean;
}

interface UseUserTerritoryOptions {
  enabled?: boolean;
}


function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validSlug(value: unknown): value is string {
  return typeof value === "string" && isValidSlug(value);
}

/** Identity that may be presented as a real territory. */
function hasValidIdentity(location: Location | null | undefined): boolean {
  return Boolean(
    location &&
      nonBlank(location.id) &&
      nonBlank(location.name) &&
      validSlug(location.slug),
  );
}

/** The single distinct match, or null when absent/ambiguous. */
function uniqueMatch<T extends { id: string }>(
  candidates: T[],
  predicate: (candidate: T) => boolean,
): T | null {
  const matches = candidates.filter(predicate);
  const ids = new Set(matches.map((candidate) => candidate.id));
  return ids.size === 1 ? matches[0] : null;
}

function assertCompletePage(page: {
  locations?: Location[] | null;
  total_count?: number;
}): Location[] {
  const locations = page.locations ?? [];
  if (
    typeof page.total_count === "number" &&
    page.total_count > locations.length
  ) {
    throw new Error("Territory children page truncated");
  }
  return locations;
}

function buildCanonicalPublicPath(input: {
  stateSlug?: string | null;
  citySlug?: string | null;
  districtSlug?: string | null;
}): string {
  const stateSlug = (input.stateSlug ?? "").trim().toLowerCase();
  const citySlug = (input.citySlug ?? "").trim().toLowerCase();
  const districtSlug = (input.districtSlug ?? "").trim().toLowerCase();

  // No canonical path without a real UF and strict slugs: "" is the honest
  // absence, never "/" or an invented segment presented as home territory.
  if (!getStateByCode(stateSlug) || !validSlug(citySlug)) return "";
  if (districtSlug && !validSlug(districtSlug)) return "";
  return districtSlug
    ? `/${stateSlug}/${citySlug}/${districtSlug}`
    : `/${stateSlug}/${citySlug}`;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function slugifyText(value: string): string {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  return normalized.replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

async function resolveActiveCityForReference(
  repo: ReturnType<typeof createLocationRepository>,
  candidateCityId: string | null,
): Promise<Location | null> {
  if (!nonBlank(candidateCityId)) return null;
  const city = await repo.findById(candidateCityId.trim());
  if (!city || city.type !== LocationType.CITY || !hasValidIdentity(city)) {
    return null;
  }

  if (city.status === LocationStatus.ACTIVE) {
    return city;
  }

  if (!nonBlank(city.parent_id)) return null;
  const siblingCities = await repo.findChildren(city.parent_id, {
    type: LocationType.CITY,
    status: LocationStatus.ACTIVE,
    page: 1,
    page_size: 5000,
  });

  const siblings = assertCompletePage(siblingCities).filter(
    (candidate) =>
      candidate.type === LocationType.CITY &&
      candidate.status === LocationStatus.ACTIVE &&
      candidate.parent_id === city.parent_id &&
      hasValidIdentity(candidate),
  );
  return (
    uniqueMatch(siblings, (candidate) => candidate.slug === city.slug) ??
    uniqueMatch(
      siblings,
      (candidate) =>
        normalizeText(candidate.name) === normalizeText(city.name),
    )
  );
}

async function resolveActiveDistrictForCity(
  repo: ReturnType<typeof createLocationRepository>,
  cityId: string,
  reference: { slug?: string | null; name?: string | null } | null,
) {
  if (!reference || !nonBlank(cityId)) return null;
  const slugHint = nonBlank(reference.slug)
    ? reference.slug.trim().toLowerCase()
    : "";
  const normalizedNameHint = nonBlank(reference.name)
    ? normalizeText(reference.name)
    : "";
  if (!validSlug(slugHint) && !normalizedNameHint) return null;

  const [neighborhoods, districts] = await Promise.all([
    repo.findChildren(cityId, {
      type: LocationType.NEIGHBORHOOD,
      status: LocationStatus.ACTIVE,
      page: 1,
      page_size: 5000,
    }),
    repo.findChildren(cityId, {
      type: LocationType.DISTRICT,
      status: LocationStatus.ACTIVE,
      page: 1,
      page_size: 5000,
    }),
  ]);
  const localities = [
    ...assertCompletePage(neighborhoods),
    ...assertCompletePage(districts),
  ].filter(
    (candidate) =>
      (candidate.type === LocationType.NEIGHBORHOOD ||
        candidate.type === LocationType.DISTRICT) &&
      candidate.status === LocationStatus.ACTIVE &&
      candidate.parent_id === cityId &&
      hasValidIdentity(candidate),
  );

  // Exact slug or exact normalized name, unique only. Substring guessing
  // ("Barra" -> "Barra Velha", blank name matching anything) invents the
  // user's home district; ambiguity proves nothing either.
  if (validSlug(slugHint)) {
    const bySlug = uniqueMatch(
      localities,
      (candidate) => candidate.slug === slugHint,
    );
    if (bySlug) return bySlug;
  }
  if (normalizedNameHint) {
    return uniqueMatch(
      localities,
      (candidate) => normalizeText(candidate.name) === normalizedNameHint,
    );
  }
  return null;
}

async function resolveStateForCity(
  repo: ReturnType<typeof createLocationRepository>,
  cityParentId: string | null,
) {
  if (!nonBlank(cityParentId)) return null;
  const maybeState = await repo.findById(cityParentId.trim());
  if (
    !maybeState ||
    maybeState.type !== LocationType.STATE ||
    !nonBlank(maybeState.id) ||
    !getStateByCode(maybeState.slug ?? "")
  ) {
    return null;
  }

  return {
    id: maybeState.id,
    slug: maybeState.slug,
  };
}

export function useUserTerritory(
  options: UseUserTerritoryOptions = {},
): UserTerritory {
  const { user } = useAuth();
  const enabled = options.enabled ?? true;

  // 1) Load primary residence canonical location id.
  const {
    data: residence,
    isLoading: residenceLoading,
    isError: residenceError,
  } = useQuery({
    queryKey: ["user-residence", "primary", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const data = await residenceService.getPrimaryResidence(user.id);
      if (!nonBlank(data?.location_id)) return null;
      return { location_id: data.location_id.trim() };
    },
    enabled: enabled && !!user?.id,
    staleTime: 5 * 60 * 1000,
  });

  // 1.1) SSOT fallback from active profile and optional neighborhood hint.
  const {
    data: profileLocation,
    isLoading: profileLoading,
    isError: profileError,
  } = useQuery({
    queryKey: ["user-profile-location", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const profile = await profileService.getActiveProfile(user.id);
      if (!profile) return null;
      return {
        location_id: nonBlank(profile.location_id)
          ? profile.location_id.trim()
          : null,
        neighborhood: nonBlank(profile.neighborhood)
          ? profile.neighborhood.trim()
          : null,
      } as ProfileTerritorySnapshot;
    },
    enabled: enabled && !!user?.id,
    staleTime: 5 * 60 * 1000,
  });

  const effectiveLocationId =
    residence?.location_id ?? profileLocation?.location_id ?? null;

  // 2) Resolve district/city from canonical UUID. If location is city-level,
  // attempt district recovery from profile neighborhood to avoid city fallback.
  const {
    data: resolved,
    isLoading: locationLoading,
    isError: locationError,
  } = useQuery<ResolvedTerritorySnapshot | null>({
      queryKey: [
        "user-territory-resolved",
        effectiveLocationId,
        profileLocation?.neighborhood ?? null,
      ],
      queryFn: async () => {
        if (!effectiveLocationId) return null;
        const repo = createLocationRepository();

        const initialLocation = await repo.findById(effectiveLocationId);
        if (!initialLocation) return null;

        const location =
          initialLocation.status === LocationStatus.ACTIVE &&
          hasValidIdentity(initialLocation)
            ? initialLocation
            : await (async () => {
                if (
                  initialLocation.type !== LocationType.CITY &&
                  initialLocation.type !== LocationType.DISTRICT &&
                  initialLocation.type !== LocationType.NEIGHBORHOOD
                ) {
                  return null;
                }

                if (initialLocation.type === LocationType.CITY) {
                  return resolveActiveCityForReference(
                    repo,
                    initialLocation.id,
                  );
                }

                const referenceCity = await resolveActiveCityForReference(
                  repo,
                  initialLocation.parent_id ?? null,
                );
                if (!referenceCity) return null;

                return resolveActiveDistrictForCity(repo, referenceCity.id, {
                  slug: initialLocation.slug,
                  name: initialLocation.name,
                });
              })();
        if (!location) return null;

        if (
          location.type === LocationType.DISTRICT ||
          location.type === LocationType.NEIGHBORHOOD
        ) {
          const city = location.parent_id
            ? await repo.findById(location.parent_id)
            : null;
          const activeCity = await resolveActiveCityForReference(
            repo,
            city?.id ?? null,
          );
          if (!activeCity) return null;
          const state = await resolveStateForCity(repo, activeCity.parent_id);
          // The district is only proven under its own parent city. When the
          // active city is a sibling replacement, re-prove the district
          // inside it exactly; otherwise present the city alone.
          const provenDistrict =
            location.parent_id === activeCity.id
              ? location
              : await resolveActiveDistrictForCity(repo, activeCity.id, {
                  slug: location.slug,
                  name: location.name,
                });
          return {
            district: provenDistrict
              ? {
                  id: provenDistrict.id,
                  name: provenDistrict.name,
                  slug: provenDistrict.slug,
                }
              : null,
            city: {
              id: activeCity.id,
              name: activeCity.name,
              slug: activeCity.slug,
            },
            state,
          };
        }

        if (location.type === LocationType.CITY) {
          const activeCity = await resolveActiveCityForReference(
            repo,
            location.id,
          );
          if (!activeCity) return null;

          const state = await resolveStateForCity(repo, activeCity.parent_id);
          const neighborhoodHint = (profileLocation?.neighborhood ?? "").trim();
          const district = neighborhoodHint
            ? await resolveActiveDistrictForCity(repo, activeCity.id, {
                slug: slugifyText(neighborhoodHint),
                name: neighborhoodHint,
              })
            : null;
          return {
            district: district
              ? { id: district.id, name: district.name, slug: district.slug }
              : null,
            city: {
              id: activeCity.id,
              name: activeCity.name,
              slug: activeCity.slug,
            },
            state,
          };
        }

        return null;
      },
      enabled: enabled && !!effectiveLocationId,
      staleTime: 10 * 60 * 1000,
    });

  return useMemo(() => {
    if (!enabled)
      return {
        homeDistrict: null,
        homeCity: null,
        hasHome: false,
        loading: false,
        error: false,
      };
    const loading = residenceLoading || profileLoading || locationLoading;
    const error = residenceError || profileError || locationError;

    if (!user)
      return {
        homeDistrict: null,
        homeCity: null,
        hasHome: false,
        loading: false,
        error: false,
      };
    if (loading)
      return {
        homeDistrict: null,
        homeCity: null,
        hasHome: false,
        loading: true,
        error,
      };
    if (!resolved)
      return {
        homeDistrict: null,
        homeCity: null,
        hasHome: false,
        loading: false,
        error,
      };

    const { district, city, state } = resolved;

    return {
      homeDistrict: district
        ? {
            id: district.id,
            name: district.name,
            path: buildCanonicalPublicPath({
              stateSlug: state?.slug,
              citySlug: city?.slug,
              districtSlug: district.slug,
            }),
          }
        : null,
      homeCity: city
        ? {
            id: city.id,
            name: city.name,
            path: buildCanonicalPublicPath({
              stateSlug: state?.slug,
              citySlug: city.slug,
            }),
          }
        : null,
      hasHome: Boolean(district || city),
      loading: false,
      error,
    };
  }, [
    enabled,
    user,
    resolved,
    residenceLoading,
    profileLoading,
    locationLoading,
    residenceError,
    profileError,
    locationError,
  ]);
}
