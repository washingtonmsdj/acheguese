/**
 * Distância desconhecida é `null`, nunca 0: 0 significa "no território"
 * e ordena como o mais próximo. A RPC espacial pode devolver
 * `distance_meters` nulo/ausente; transformar isso em 0 inventava
 * proximidade que o dado não prova. A origem é sempre a referência
 * do usuário — nunca um centro de território presumido.
 */
export function normalizeNearbyDistanceMeters(
  meters: number | null | undefined,
): number | null {
  return typeof meters === "number" && Number.isFinite(meters) && meters >= 0
    ? meters
    : null;
}

/**
 * Distância a partir da referência do usuário (GPS/endereço): 0 é
 * "0 m" da referência, não "no território" — território não é a
 * origem do cálculo e afirmar isso inventava o centro.
 */
export function formatNearbyDistance(
  meters: number | null | undefined,
): string {
  const distance = normalizeNearbyDistanceMeters(meters);
  if (distance === null) return "Distância não informada";
  if (distance < 1000) return `${Math.round(distance)} m`;
  return `${(distance / 1000).toFixed(1).replace(".", ",")} km`;
}

export interface NearbyCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * Centro de busca provado: números finitos dentro do globo e fora
 * de (0,0) — o par nulo que `Number(null)`/`Number("")` fabricam.
 * Strings numéricas de metadata são aceitas; null/""/booleanos não.
 */
export function normalizeNearbyCoordinates(
  latitude: unknown,
  longitude: unknown,
): NearbyCoordinates | null {
  const toCoordinate = (value: unknown): number | null => {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  };
  const lat = toCoordinate(latitude);
  const lng = toCoordinate(longitude);
  if (lat === null || lng === null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

/** Mais próximo primeiro; distância desconhecida sempre por último. */
export function compareNearbyDistance(
  left: number | null | undefined,
  right: number | null | undefined,
): number {
  const leftDistance = normalizeNearbyDistanceMeters(left);
  const rightDistance = normalizeNearbyDistanceMeters(right);
  if (leftDistance === null && rightDistance === null) return 0;
  if (leftDistance === null) return 1;
  if (rightDistance === null) return -1;
  return leftDistance - rightDistance;
}
