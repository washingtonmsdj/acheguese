/**
 * Coordenadas do centro de um location (metadata.center_latitude/longitude).
 *
 * SSOT de parse/validação para o admin de território: a página coleta texto
 * (pt-BR usa vírgula decimal) e o LocationAdminService grava metadata.
 * Sem isto, parseFloat("-12,97") gravava -12 com confidence "high",
 * valores fora de faixa/NaN passavam e par parcial era ignorado em
 * silêncio atrás de toast de sucesso.
 */

export type CenterCoordinatePairParse =
  | { kind: 'empty' }
  | { kind: 'valid'; latitude: number; longitude: number }
  | { kind: 'invalid'; message: string };

// Decimal simples com ponto ou vírgula. Rejeita milhar ("1.234,5"),
// expoente, texto colado ("-12,97abc") e separador sem dígito ("-,5").
// Parse manual (sem regex): o gate lint:security roda com
// --no-inline-config e reprova regex com quantificador aninhado
// (security/detect-unsafe-regex), sem aceitar disable pontual.
function isAsciiDigits(value: string): boolean {
  if (value === '') return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return true;
}

function parseCoordinateInput(raw: string): number | null {
  const trimmed = raw.trim();
  const unsigned =
    trimmed.startsWith('+') || trimmed.startsWith('-')
      ? trimmed.slice(1)
      : trimmed;
  const separatorIndex = Math.max(
    unsigned.indexOf('.'),
    unsigned.indexOf(','),
  );
  const integerPart =
    separatorIndex === -1 ? unsigned : unsigned.slice(0, separatorIndex);
  const fractionPart =
    separatorIndex === -1 ? null : unsigned.slice(separatorIndex + 1);
  if (!isAsciiDigits(integerPart)) return null;
  if (fractionPart !== null && !isAsciiDigits(fractionPart)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

export function parseCenterCoordinatePair(
  latitudeInput: string,
  longitudeInput: string,
): CenterCoordinatePairParse {
  const hasLatitude = latitudeInput.trim() !== '';
  const hasLongitude = longitudeInput.trim() !== '';

  if (!hasLatitude && !hasLongitude) return { kind: 'empty' };
  if (hasLatitude !== hasLongitude) {
    return {
      kind: 'invalid',
      message: 'Informe latitude e longitude juntas, ou deixe as duas vazias.',
    };
  }

  const latitude = parseCoordinateInput(latitudeInput);
  if (latitude === null || latitude < -90 || latitude > 90) {
    return {
      kind: 'invalid',
      message: 'Latitude inválida: use um número entre -90 e 90 (ex.: -12,9714).',
    };
  }

  const longitude = parseCoordinateInput(longitudeInput);
  if (longitude === null || longitude < -180 || longitude > 180) {
    return {
      kind: 'invalid',
      message: 'Longitude inválida: use um número entre -180 e 180 (ex.: -38,5124).',
    };
  }

  return { kind: 'valid', latitude, longitude };
}

/**
 * Guarda de escrita: metadata sem coordenadas é válida; par presente tem
 * de ser completo, numérico, finito e dentro da faixa. Qualquer outra
 * forma lança em vez de gravar coordenada errada como se fosse certa.
 */
export function assertValidCenterCoordinates(
  metadata: Record<string, unknown>,
): void {
  const latitude = metadata.center_latitude;
  const longitude = metadata.center_longitude;
  const hasLatitude = latitude !== undefined && latitude !== null;
  const hasLongitude = longitude !== undefined && longitude !== null;

  if (!hasLatitude && !hasLongitude) return;
  if (hasLatitude !== hasLongitude) {
    throw new Error(
      'Coordenadas incompletas: center_latitude e center_longitude devem ser gravadas juntas.',
    );
  }
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90
  ) {
    throw new Error(
      `Latitude inválida: ${String(latitude)} (deve ser número entre -90 e 90).`,
    );
  }
  if (
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error(
      `Longitude inválida: ${String(longitude)} (deve ser número entre -180 e 180).`,
    );
  }
}
