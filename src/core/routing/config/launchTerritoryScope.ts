/**
 * SSOT do recorte territorial do lançamento.
 *
 * No lançamento apenas a cidade de lançamento, a comunidade de lançamento
 * (o Complexo) e seus bairros oficiais são destinos públicos. Outros
 * territórios da cidade podem resolver, mas ainda não foram integrados:
 * a navegação mostra "em breve" em vez de abrir um portal sem conteúdo.
 *
 * Integrar um bairro é ampliar este recorte acrescentando-o ao grupo oficial.
 * Não existe redirect silencioso nem portal sintético enquanto isso não acontece.
 */

import { LocationType } from "@/core/location/types";

import type { ResolvedTerritory } from "../hooks/useResolveTerritoryFromUrl";
import {
  LAUNCH_CITY_GEOGRAPHIC_PATH,
  LAUNCH_CITY_SLUG,
  LAUNCH_COMMUNITY_MEMBER_SLUGS,
  LAUNCH_COMMUNITY_SLUG,
} from "../utils/publicTerritoryFallbacks";
import {
  resolveLaunchTerritoryEnvironment,
  type LaunchEnvironment,
} from "./territoryEnvironment";

function readRuntimeEnvironment(): LaunchEnvironment {
  // Fora do bundle Vite (tooling Node) import.meta.env nao existe:
  // o recorte cai nas constantes oficiais em vez de quebrar.
  try {
    return (import.meta.env ?? {}) as unknown as LaunchEnvironment;
  } catch {
    return {};
  }
}

export interface LaunchTerritoryScope {
  citySlug: string;
  cityGeographicPath: string;
  communitySlug: string;
  memberSlugs: readonly string[];
}

function normalizeGeographicPath(path: string | null | undefined): string {
  const segments = (path ?? "").trim().replace(/\\/g, "/").split("/");
  const normalized = segments.filter(Boolean).join("/");
  return normalized ? "/" + normalized : "";
}

function isLaunchCityPath(path: string | null | undefined, scope: LaunchTerritoryScope): boolean {
  return normalizeGeographicPath(path) === scope.cityGeographicPath;
}

function isDirectLaunchCityMember(
  path: string | null | undefined,
  scope: LaunchTerritoryScope,
): boolean {
  const normalizedPath = normalizeGeographicPath(path);
  const prefix = `${scope.cityGeographicPath}/`;
  if (!normalizedPath.startsWith(prefix)) return false;

  const memberPath = normalizedPath.slice(prefix.length);
  return memberPath.length > 0 && !memberPath.includes("/");
}

export function resolveLaunchTerritoryScope(
  env: LaunchEnvironment = readRuntimeEnvironment(),
): LaunchTerritoryScope {
  const launch = resolveLaunchTerritoryEnvironment(env);

  const citySlug = launch.city || LAUNCH_CITY_SLUG;
  const cityGeographicPath = normalizeGeographicPath(
    launch.state && launch.city
      ? `/${launch.country}/${launch.state}/${launch.city}`
      : LAUNCH_CITY_GEOGRAPHIC_PATH,
  );

  return {
    citySlug,
    cityGeographicPath,
    communitySlug: launch.communitySlug || LAUNCH_COMMUNITY_SLUG,
    memberSlugs: LAUNCH_COMMUNITY_MEMBER_SLUGS,
  };
}

/**
 * Três estados possíveis:
 * - "portal": o Complexo e seus bairros oficiais, com produto completo.
 * - "city-entry": a cidade de lançamento. A URL existe e é indexável, mas
 *   ainda não é um portal: só apresenta a cobertura atual.
 * - "not-integrated": reconhecido, fora do recorte. Responde "em breve".
 *
 * Falha fechada: o que não for reconhecido explicitamente fica de fora.
 */
export type LaunchTerritoryAccess = "portal" | "city-entry" | "not-integrated";

export function resolveLaunchTerritoryAccess(
  resolved: ResolvedTerritory,
  env: LaunchEnvironment = readRuntimeEnvironment(),
): LaunchTerritoryAccess {
  if (!resolved) return "not-integrated";

  const scope = resolveLaunchTerritoryScope(env);

  if (resolved.kind === "group") {
    const { group } = resolved;
    const members = group.members ?? [];
    const hasOfficialLaunchMembers =
      members.length === scope.memberSlugs.length &&
      scope.memberSlugs.every((slug) =>
        members.some((member) =>
          member.slug === slug &&
          member.parent_id === group.anchor_city_id &&
          isDirectLaunchCityMember(member.geographic_path, scope),
        ),
      );

    return group.slug === scope.communitySlug && hasOfficialLaunchMembers
      ? "portal"
      : "not-integrated";
  }

  const { location } = resolved;

  if (
    location.type === LocationType.COUNTRY ||
    location.type === LocationType.STATE
  ) {
    return "portal";
  }

  if (location.type === LocationType.CITY) {
    return location.slug === scope.citySlug &&
      isLaunchCityPath(location.geographic_path, scope)
      ? "city-entry"
      : "not-integrated";
  }

  return scope.memberSlugs.includes(location.slug) &&
    isDirectLaunchCityMember(location.geographic_path, scope)
    ? "portal"
    : "not-integrated";
}
