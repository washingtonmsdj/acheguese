/**
 * Sinais públicos da loja (vitrine): só exibir o que está provado.
 *
 * Loja sem avaliação tem rating 0 — exibir "0.0" inventa nota ruim
 * (regra `rating > 0` já usada no GastronomyCard). Tempo de entrega
 * ausente não vira faixa padrão ("20-40 min" inventado): extremo
 * parcial vira "25 min"/"até 50 min" e faixa invertida é omitida.
 * Mesma semântica do hero do detalhe (onda 308A).
 */

export function ratingLabel(rating: number | null | undefined): string | null {
  return typeof rating === 'number' && Number.isFinite(rating) && rating > 0
    ? rating.toFixed(1)
    : null;
}

function provenMinutes(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
}

export function deliveryTimeLabel(
  min: number | null | undefined,
  max: number | null | undefined,
): string | null {
  const deliveryMin = provenMinutes(min);
  const deliveryMax = provenMinutes(max);

  if (deliveryMin !== null && deliveryMax !== null) {
    if (deliveryMax < deliveryMin) return null;
    return deliveryMax === deliveryMin
      ? `${deliveryMin} min`
      : `${deliveryMin}-${deliveryMax} min`;
  }
  if (deliveryMin !== null) return `${deliveryMin} min`;
  if (deliveryMax !== null) return `até ${deliveryMax} min`;
  return null;
}
