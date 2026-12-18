/**
 * mapFocusTarget — SSOT do deep-link de foco do mapa (`/mapa?lat=..&lng=..`).
 *
 * Produtor (ViewOnMapButton) e consumidor (MapaPageV4) compartilham esta
 * validação: link gerado nunca carrega coordenada que o mapa rejeitaria, e
 * link recebido inválido é erro explícito — nunca "sem foco" silencioso nem
 * pin inventado. Nome/posição vindos da URL são proveniência `url`
 * (não confirmados pela plataforma) e devem ser sinalizados como tal.
 */

import {
  MAP_FOCUS_DEFAULT_ZOOM,
  MAP_FOCUS_MAX_NAME_LENGTH,
  MAP_FOCUS_MAX_ZOOM,
  MAP_FOCUS_MIN_ZOOM,
  MAP_FOCUS_PLACEHOLDER_EPSILON,
} from '../config/mapFocusConfig';

export interface MapFocusTarget {
  latitude: number;
  longitude: number;
  zoom: number;
  name: string;
  /** Proveniência: valores vieram da URL, sem confirmação da plataforma. */
  source: 'url';
}

export type MapFocusTargetParse =
  | { kind: 'none' }
  | { kind: 'valid'; target: MapFocusTarget }
  | { kind: 'invalid'; reason: 'incomplete' | 'malformed' | 'out-of-range' | 'placeholder' };

const DEFAULT_ZOOM = MAP_FOCUS_DEFAULT_ZOOM;
const MIN_ZOOM = MAP_FOCUS_MIN_ZOOM;
const MAX_ZOOM = MAP_FOCUS_MAX_ZOOM;
const MAX_NAME_LENGTH = MAP_FOCUS_MAX_NAME_LENGTH;
const PLACEHOLDER_EPSILON = MAP_FOCUS_PLACEHOLDER_EPSILON;

/**
 * Decimal estrito sem regex: rejeita '', ' ', hex, 'Infinity' e lixo
 * que Number() aceitaria. Forma: [+-]? dígitos [. dígitos] [eE [+-] dígitos],
 * com pelo menos um dígito na mantissa.
 */
function isStrictDecimal(value: string): boolean {
  let i = 0;
  if (value[i] === '+' || value[i] === '-') i += 1;
  let mantissaDigits = 0;
  while (i < value.length && value[i] >= '0' && value[i] <= '9') { i += 1; mantissaDigits += 1; }
  if (value[i] === '.') {
    i += 1;
    while (i < value.length && value[i] >= '0' && value[i] <= '9') { i += 1; mantissaDigits += 1; }
  }
  if (mantissaDigits === 0) return false;
  if (value[i] === 'e' || value[i] === 'E') {
    i += 1;
    if (value[i] === '+' || value[i] === '-') i += 1;
    let exponentDigits = 0;
    while (i < value.length && value[i] >= '0' && value[i] <= '9') { i += 1; exponentDigits += 1; }
    if (exponentDigits === 0) return false;
  }
  return i === value.length;
}

export function isValidMapCoordinatePair(
  latitude: unknown,
  longitude: unknown,
): latitude is number {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180 &&
    !(Math.abs(latitude) < PLACEHOLDER_EPSILON && Math.abs(longitude) < PLACEHOLDER_EPSILON)
  );
}

function parseCoordinate(raw: string): number | null {
  const trimmed = raw.trim();
  if (!isStrictDecimal(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export function parseMapFocusTarget(searchParams: URLSearchParams): MapFocusTargetParse {
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');

  if (latParam === null && lngParam === null) return { kind: 'none' };
  if (!latParam?.trim() || !lngParam?.trim()) return { kind: 'invalid', reason: 'incomplete' };

  const latitude = parseCoordinate(latParam);
  const longitude = parseCoordinate(lngParam);
  if (latitude === null || longitude === null) return { kind: 'invalid', reason: 'malformed' };

  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return { kind: 'invalid', reason: 'out-of-range' };
  }
  if (!isValidMapCoordinatePair(latitude, longitude)) {
    return { kind: 'invalid', reason: 'placeholder' };
  }

  const rawZoom = searchParams.get('z') ?? searchParams.get('zoom');
  const parsedZoom = rawZoom === null ? null : parseCoordinate(rawZoom);
  const zoom =
    parsedZoom === null ? DEFAULT_ZOOM : Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, parsedZoom));

  const rawName = (searchParams.get('name') ?? searchParams.get('highlight') ?? '').trim();
  const name = rawName ? rawName.slice(0, MAX_NAME_LENGTH) : 'Estabelecimento';

  return { kind: 'valid', target: { latitude, longitude, zoom, name, source: 'url' } };
}
