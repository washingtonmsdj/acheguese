import { isValidCoordinates } from "@/shared/validation/validators/common.validators";
import { NEARBY_REFERENCE_TTL_MS } from "../config/nearbyConfig";

export type NearbyReferenceType = "address" | "gps";

export interface NearbyReference {
  type: NearbyReferenceType;
  label: string;
  latitude: number;
  longitude: number;
  /** Epoch ms em que a referência foi obtida/definida. */
  savedAt: number;
}

export function nearbyReferenceExpiresAt(reference: NearbyReference): number {
  return reference.savedAt + NEARBY_REFERENCE_TTL_MS[reference.type];
}

export function isNearbyReferenceExpired(
  reference: NearbyReference,
  now: number,
): boolean {
  return now >= nearbyReferenceExpiresAt(reference);
}

function isNearbyReference(value: unknown): value is NearbyReference {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<NearbyReference>;
  return (
    (candidate.type === "address" || candidate.type === "gps") &&
    typeof candidate.label === "string" &&
    candidate.label.trim().length > 0 &&
    // Rótulo sentinela de serialização quebrada não é lugar provado.
    !/^(undefined|null|nan)$/i.test(candidate.label.trim()) &&
    isValidCoordinates(candidate.latitude, candidate.longitude) &&
    // (0, 0) é o sentinela de coordenada ausente, não um ponto de busca.
    !(candidate.latitude === 0 && candidate.longitude === 0) &&
    typeof candidate.savedAt === "number" &&
    Number.isFinite(candidate.savedAt)
  );
}

/**
 * Lê a referência salva de forma fail-closed: formato legado sem `savedAt`,
 * tipo/rótulo/coordenadas inválidos, timestamp no futuro (relógio divergente)
 * ou TTL vencido retornam `null` — a página volta a pedir a localização em
 * vez de tratar uma referência velha ou duvidosa como atual.
 */
export function parseNearbyReference(
  raw: string | null,
  now: number,
): NearbyReference | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isNearbyReference(parsed)) return null;
  if (parsed.savedAt > now) return null;
  if (isNearbyReferenceExpired(parsed, now)) return null;
  return parsed;
}

/** Idade rotulada da referência, para nunca apresentá-la como "agora". */
export function formatNearbyReferenceAge(
  reference: NearbyReference,
  now: number,
): string {
  const ageMs = Math.max(0, now - reference.savedAt);
  const ageMinutes = Math.floor(ageMs / 60_000);
  if (ageMinutes < 1) return "agora mesmo";
  if (ageMinutes < 60) return `há ${ageMinutes} min`;
  const ageHours = Math.floor(ageMinutes / 60);
  return ageHours === 1 ? "há 1 h" : `há ${ageHours} h`;
}

/**
 * Cria referência validada (onda 278): coordenadas inválidas ou o
 * sentinela (0,0) retornam null em vez de virar origem de distância.
 */
export function createNearbyReference(
  type: NearbyReferenceType,
  label: string,
  latitude: number,
  longitude: number,
  now: number = Date.now(),
): NearbyReference | null {
  const reference: NearbyReference = {
    type,
    label: label.trim(),
    latitude,
    longitude,
    savedAt: now,
  };
  return isNearbyReference(reference) ? reference : null;
}
