/**
 * Distância desconhecida é `null`, nunca 0: 0 significa "no território"
 * e ordena como o mais próximo. A RPC espacial pode devolver
 * `distance_meters` nulo/ausente; transformar isso em 0 inventava
 * proximidade que o dado não prova.
 */
export function normalizeNearbyDistanceMeters(
  meters: number | null | undefined,
): number | null {
  return typeof meters === "number" && Number.isFinite(meters) && meters >= 0
    ? meters
    : null;
}

export function formatNearbyDistance(
  meters: number | null | undefined,
): string {
  const distance = normalizeNearbyDistanceMeters(meters);
  if (distance === null) return "Distância não informada";
  if (distance === 0) return "No território";
  if (distance < 1000) return `${Math.round(distance)} m`;
  return `${(distance / 1000).toFixed(1).replace(".", ",")} km`;
}

export function formatNearbyTerritoryDistance(
  meters: number | null | undefined,
): string {
  const distance = formatNearbyDistance(meters);
  return distance === "No território" || distance === "Distância não informada"
    ? distance
    : `${distance} do centro do território`;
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
