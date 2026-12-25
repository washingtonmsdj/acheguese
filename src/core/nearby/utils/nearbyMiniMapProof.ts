import { isValidCoordinates } from "@/core/maps/types/core";
import { NEARBY_RADIUS_OPTIONS_KM } from "../config/nearbyConfig";
import type { NearbyBusiness } from "../domain/types";
import { normalizeNearbyDistanceMeters } from "./nearbyDistance";
import { normalizeNearbyRating } from "./nearbyRating";

/**
 * Prova de fronteira do minimapa "Perto de mim" (fail-closed).
 *
 * O componente recebia centro, raio e empresas sem prova: coordenada fora
 * da faixa WGS84 (`lat 999`, `NaN`, string) virava centro do mapa, raio
 * inválido caía num zoom inventado, e empresa com id/nome em branco,
 * coordenada inválida ou `canonicalUrl` externa (`//evil.example/...`,
 * `https://...`) virava marcador clicável que navegava para fora.
 * O corte de 30 acontecia antes de qualquer filtro, descartando empresas
 * válidas atrás de registros inválidos. Aqui só afirma o provado:
 * centro/raio sem prova => `null` (estado honesto, sem mapa); empresa sem
 * prova => fora dos marcadores; distância/rating reutilizam os SSOTs de
 * normalização existentes (desconhecido nunca vira 0 próximo nem reputação).
 */

export const NEARBY_MINIMAP_MARKER_LIMIT = 30;

const MAX_RADIUS_KM = Math.max(...NEARBY_RADIUS_OPTIONS_KM);
const PLACEHOLDER_TEXT = new Set(["undefined", "null", "nan"]);

function provenText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_TEXT.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

function provenCoordinates(
  latitude: unknown,
  longitude: unknown,
): { latitude: number; longitude: number } | null {
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !isValidCoordinates({ latitude, longitude })
  ) {
    return null;
  }
  // 0,0 é o sentinela de "sem centro" do fluxo Nearby (useNearbyBusinesses
  // desabilita a busca com ele); afirmá-lo como centro provado é falso.
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

/** Centro do minimapa só com coordenada WGS84 provada. */
export function proveNearbyMiniMapCenter(
  userLocation: unknown,
): { latitude: number; longitude: number } | null {
  if (!userLocation || typeof userLocation !== "object") return null;
  const { latitude, longitude } = userLocation as {
    latitude?: unknown;
    longitude?: unknown;
  };
  return provenCoordinates(latitude, longitude);
}

/** Raio só dentro do domínio oferecido pela tela (opções SSOT). */
export function proveNearbyMiniMapRadiusKm(radiusKm: unknown): number | null {
  return typeof radiusKm === "number" &&
    Number.isFinite(radiusKm) &&
    radiusKm > 0 &&
    radiusKm <= MAX_RADIUS_KM
    ? radiusKm
    : null;
}

/**
 * URL canônica só como caminho interno absoluto provado: sem esquema, sem
 * `//host`, sem barra invertida, query/hash, espaços/controle, segmentos
 * vazios ou `.`/`..`, nem separador codificado (`%2f`/`%5c`).
 */
export function proveNearbyCanonicalUrl(value: unknown): string | null {
  if (typeof value !== "string" || value !== value.trim()) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (/[\s\\?#]/.test(value)) return null;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return null;
  }
  if (/%2f|%5c/i.test(value)) return null;
  const segments = value.slice(1).split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    return null;
  }
  return value;
}

/**
 * Empresas provadas para marcador, deduplicadas por id (primeira vence) e
 * cortadas no limite só depois da prova.
 */
export function proveNearbyMiniMapBusinesses(
  businesses: unknown,
): NearbyBusiness[] {
  if (!Array.isArray(businesses)) return [];
  const seen = new Set<string>();
  const proven: NearbyBusiness[] = [];

  for (const entry of businesses) {
    if (proven.length >= NEARBY_MINIMAP_MARKER_LIMIT) break;
    if (!entry || typeof entry !== "object") continue;
    const business = entry as Record<string, unknown>;

    const id = provenText(business.id);
    const name = provenText(business.name);
    const category = provenText(business.category);
    const coordinates = provenCoordinates(business.latitude, business.longitude);
    const canonicalUrl = proveNearbyCanonicalUrl(business.canonicalUrl);
    if (!id || !name || !category || !coordinates || !canonicalUrl) continue;
    if (seen.has(id)) continue;
    seen.add(id);

    proven.push({
      id,
      name,
      category,
      distanceMeters: normalizeNearbyDistanceMeters(
        business.distanceMeters as number | null | undefined,
      ),
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      canonicalUrl,
      ...(provenText(business.neighborhood)
        ? { neighborhood: provenText(business.neighborhood) as string }
        : {}),
      ...(provenText(business.city)
        ? { city: provenText(business.city) as string }
        : {}),
      rating: normalizeNearbyRating(business.rating as number | null | undefined),
      verified: business.verified === true,
    });
  }

  return proven;
}
