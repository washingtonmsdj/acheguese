export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Único dono da regra "esta coordenada é um lugar real?" (cartão 208).
 *
 * Válida somente quando o par inteiro é número finito dentro da faixa
 * WGS84 (lat ±90, lng ±180) e não é o sentinela (0,0) — o ponto no
 * oceano que aparece quando falta geocodificação. Um eixo zero sozinho
 * é lugar real (equador/meridiano) e passa.
 *
 * Fail-closed e atômico: meio-par, string, NaN/Infinity ou fora da
 * faixa retornam `null` — sem coerção, sem clamp, sem "consertar"
 * lat/lng trocados. Quem chama decide o fallback honesto (endereço
 * textual, referência do território rotulada ou "não informado").
 */
export function parseCoordinates(
  latitude: unknown,
  longitude: unknown,
): Coordinates | null {
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    return null;
  }

  return { latitude, longitude };
}

export function isValidCoordinates(
  latitude: unknown,
  longitude: unknown,
): latitude is number {
  return parseCoordinates(latitude, longitude) !== null;
}
