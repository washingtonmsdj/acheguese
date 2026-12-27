/**
 * useResolveTerritoryFromUrl
 *
 * Resolves the public territory exclusively from the canonical territory URL.
 *
 * Canonical patterns:
 *   /:state/:city
 *   /:state/:city/:territorySlug
 *   /:state/:city/:module
 *   /:state/:city/:territorySlug/:module
 *
 * A territorySlug may identify either a public Location below the city or an
 * active TerritorialGroup anchored in that city. Product modules (including
 * Community) consume this result; they never participate in territory identity
 * resolution.
 */

import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";

import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { territorialGroupService } from "@/core/territorial";

import type { ResolvedTerritory } from "../types/territoryResolution";
import { parsePublicTerritoryPath } from "../utils/publicTerritoryPath";
import { resolvePublicTerritoryFallback } from "../utils/publicTerritoryFallbacks";
import { isTerritoryPubliclyNavigable } from "../utils/territoryVisibility";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

export const TERRITORY_RESOLVE_STATUS = {
  IDLE: "idle",
  LOADING: "loading",
  RESOLVED_LOCATION: "resolved_location",
  RESOLVED_GROUP: "resolved_group",
  NOT_FOUND: "not_found",
  INACTIVE: "inactive",
  RESTRICTED: "restricted",
  ERROR: "error",
} as const;

export type TerritoryResolveStatus =
  (typeof TERRITORY_RESOLVE_STATUS)[keyof typeof TERRITORY_RESOLVE_STATUS];

export type { ResolvedTerritory } from "../types/territoryResolution";

export interface TerritoryResolveResult {
  status: TerritoryResolveStatus;
  resolved: ResolvedTerritory;
  error: string | null;
}

const RESOLVE_TIMEOUT_MS = 6000;

function createResolvedFallbackResult(
  fallback: ResolvedTerritory,
): TerritoryResolveResult | null {
  if (!fallback) return null;

  return {
    status:
      fallback.kind === "group"
        ? TERRITORY_RESOLVE_STATUS.RESOLVED_GROUP
        : TERRITORY_RESOLVE_STATUS.RESOLVED_LOCATION,
    resolved: fallback,
    error: null,
  };
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = RESOLVE_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`Territory resolution timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

interface ResolvableAddress {
  country: string;
  state: string;
  city: string;
  territorySlug?: string;
}

async function resolveTerritoryAddress({
  country,
  state,
  city,
  territorySlug,
}: ResolvableAddress): Promise<TerritoryResolveResult> {
  const locationRepo = createLocationRepository();
  const cityPath = `/${country}/${state}/${city}`;
  const cityLocation = await withTimeout(
    locationRepo.findByPath(cityPath),
  );

  if (!cityLocation) {
    return {
      status: TERRITORY_RESOLVE_STATUS.NOT_FOUND,
      resolved: null,
      error: `Cidade não encontrada: ${cityPath}`,
    };
  }

  if (cityLocation.status !== "active") {
    return {
      status: TERRITORY_RESOLVE_STATUS.INACTIVE,
      resolved: null,
      error: `Cidade inativa: ${cityLocation.name}`,
    };
  }

  if (!isTerritoryPubliclyNavigable(cityLocation.metadata)) {
    return {
      status: TERRITORY_RESOLVE_STATUS.RESTRICTED,
      resolved: null,
      error: `${cityLocation.name} não está disponível para navegação pública no momento.`,
    };
  }

  if (!territorySlug) {
    return {
      status: TERRITORY_RESOLVE_STATUS.RESOLVED_LOCATION,
      resolved: { kind: "location", location: cityLocation },
      error: null,
    };
  }

  const scopedPath = `${cityPath}/${territorySlug}`;
  const [locationCandidate, groupCandidate] = await Promise.all([
    withTimeout(locationRepo.findByPath(scopedPath)),
    withTimeout(
      territorialGroupService.getGroupBySlugAndCity(
        territorySlug,
        cityLocation.id,
      ),
    ),
  ]);

  if (locationCandidate && groupCandidate) {
    return {
      status: TERRITORY_RESOLVE_STATUS.ERROR,
      resolved: null,
      error:
        `Slug territorial ambíguo em ${city}: "${territorySlug}". ` +
        "Locations e grupos territoriais devem compartilhar um namespace único.",
    };
  }

  if (locationCandidate) {
    if (locationCandidate.parent_id !== cityLocation.id) {
      return {
        status: TERRITORY_RESOLVE_STATUS.NOT_FOUND,
        resolved: null,
        error: `Território ${territorySlug} não pertence a ${city}`,
      };
    }

    if (locationCandidate.status !== "active") {
      return {
        status: TERRITORY_RESOLVE_STATUS.INACTIVE,
        resolved: null,
        error: `Território inativo: ${locationCandidate.name}`,
      };
    }

    if (!isTerritoryPubliclyNavigable(locationCandidate.metadata)) {
      return {
        status: TERRITORY_RESOLVE_STATUS.RESTRICTED,
        resolved: null,
        error: `${locationCandidate.name} não está disponível para navegação pública no momento.`,
      };
    }

    return {
      status: TERRITORY_RESOLVE_STATUS.RESOLVED_LOCATION,
      resolved: { kind: "location", location: locationCandidate },
      error: null,
    };
  }

  if (groupCandidate) {
    if (groupCandidate.status !== "active") {
      return {
        status: TERRITORY_RESOLVE_STATUS.INACTIVE,
        resolved: null,
        error: `Território inativo: ${groupCandidate.name}`,
      };
    }

    if (!isTerritoryPubliclyNavigable(groupCandidate.metadata)) {
      return {
        status: TERRITORY_RESOLVE_STATUS.RESTRICTED,
        resolved: null,
        error: `${groupCandidate.name} não está disponível para navegação pública no momento.`,
      };
    }

    const withMembers = await withTimeout(
      territorialGroupService.getGroupWithMembers(groupCandidate.id),
    );

    if (!withMembers || withMembers.members.length === 0) {
      return {
        status: TERRITORY_RESOLVE_STATUS.NOT_FOUND,
        resolved: null,
        error: `Grupo territorial sem membros ativos: ${territorySlug}`,
      };
    }

    return {
      status: TERRITORY_RESOLVE_STATUS.RESOLVED_GROUP,
      resolved: { kind: "group", group: withMembers },
      error: null,
    };
  }

  return {
    status: TERRITORY_RESOLVE_STATUS.NOT_FOUND,
    resolved: null,
    error: `Território não encontrado: ${scopedPath}`,
  };
}

/**
 * O território não muda enquanto a pessoa navega. O que já foi resolvido vale
 * por alguns minutos nesta aba, e quem pergunta ao mesmo tempo (layout e
 * página) divide a mesma consulta. Falha e "não encontrado" nunca ficam
 * guardados: a próxima tela tenta de novo.
 */
const RESOLUTION_TTL_MS = 5 * 60 * 1000;

interface CachedResolution {
  pending: Promise<TerritoryResolveResult>;
  settled: TerritoryResolveResult | null;
  expiresAt: number;
}

const resolutions = new Map<string, CachedResolution>();

const resolutionKey = ({ country, state, city, territorySlug }: ResolvableAddress) =>
  [country, state, city, territorySlug ?? ""].join("/");

function readResolution(address: ResolvableAddress): TerritoryResolveResult | null {
  const cached = resolutions.get(resolutionKey(address));
  return cached && cached.expiresAt > Date.now() ? cached.settled : null;
}

function requestResolution(address: ResolvableAddress): Promise<TerritoryResolveResult> {
  const key = resolutionKey(address);
  const cached = resolutions.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.pending;

  const entry: CachedResolution = {
    pending: resolveTerritoryAddress(address),
    settled: null,
    expiresAt: Date.now() + RESOLUTION_TTL_MS,
  };
  const forget = () => {
    if (resolutions.get(key) === entry) resolutions.delete(key);
  };
  entry.pending.then((result) => {
    if (result.resolved) entry.settled = result;
    else forget();
  }, forget);
  resolutions.set(key, entry);
  return entry.pending;
}

/** Esquece o que foi resolvido nesta aba. */
export function clearTerritoryResolutions(): void {
  resolutions.clear();
}

export function useResolveTerritoryFromUrl(): TerritoryResolveResult {
  const location = useLocation();
  const params = useParams<{
    country?: string;
    state?: string;
    city?: string;
    territorySlug?: string;
  }>();

  const pathname = location.pathname;
  const parsedPath = parsePublicTerritoryPath(pathname);
  const country = params.country ?? TERRITORY_CONFIG.defaultCountry;
  const state = params.state ?? parsedPath.state;
  const city = params.city ?? parsedPath.city;
  const territorySlug = params.territorySlug ?? parsedPath.territorySlug;

  return useResolvedTerritory({ country, state, city, territorySlug });
}

export interface TerritoryAddress {
  country?: string;
  state?: string;
  city?: string;
  territorySlug?: string;
  /** false: não consulta nada e fica em `idle`. */
  enabled?: boolean;
}

/** A mesma resolução, para quem conhece o território sem depender da URL. */
export function useResolvedTerritory({
  country,
  state,
  city,
  territorySlug,
  enabled = true,
}: TerritoryAddress): TerritoryResolveResult {
  const [result, setResult] = useState<TerritoryResolveResult>(
    () =>
      (enabled && country && state && city
        ? readResolution({ country, state, city, territorySlug })
        : null) ?? {
        status: TERRITORY_RESOLVE_STATUS.IDLE,
        resolved: null,
        error: null,
      },
  );

  useEffect(() => {
    if (!enabled) return;

    const fallback = resolvePublicTerritoryFallback({
      state,
      city,
      territorySlug,
    });

    if (!country || !state || !city) {
      const fallbackResult = createResolvedFallbackResult(fallback);
      setResult(
        fallbackResult ?? {
          status: TERRITORY_RESOLVE_STATUS.NOT_FOUND,
          resolved: null,
          error: "Território inválido na URL informada.",
        },
      );
      return;
    }

    const address = { country, state, city, territorySlug };
    const known = readResolution(address);
    if (known) {
      setResult(known);
      return;
    }

    let cancelled = false;
    setResult({
      status: TERRITORY_RESOLVE_STATUS.LOADING,
      resolved: null,
      error: null,
    });

    requestResolution(address)
      .catch(
        (error): TerritoryResolveResult =>
          createResolvedFallbackResult(fallback) ?? {
            status: TERRITORY_RESOLVE_STATUS.ERROR,
            resolved: null,
            error: getFriendlyErrorMessage(
              error,
              "Erro desconhecido ao resolver território",
            ),
          },
      )
      .then((next) => {
        if (!cancelled) setResult(next);
      });

    return () => {
      cancelled = true;
    };
  }, [city, country, enabled, state, territorySlug]);

  return result;
}
