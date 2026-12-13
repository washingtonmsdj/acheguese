/**
 * Distância inválida (NaN, infinita, negativa, ausente) nunca vira número
 * inventado no badge: "NaN m" / "-500 m" vazavam crus para a tela.
 */
export function formatDistanceBadge(
  meters: number | null | undefined,
): string {
  if (typeof meters !== "number" || !Number.isFinite(meters) || meters < 0) {
    return "Distância não informada";
  }
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}
