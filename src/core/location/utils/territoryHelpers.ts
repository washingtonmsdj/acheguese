/**
 * Territory Helpers
 *
 * Funções utilitárias para extrair informações de territórios
 * de forma dinâmica, sem hardcoded.
 *
 * Fail-closed: cidade/UF só são apresentadas como fato quando o
 * geographic_path está numa forma canônica comprovável — interna
 * `/br/<uf>/<cidade>[/<bairro>]` ou pública equivalente
 * `/<uf>/<cidade>[/<bairro>]` (mesma equivalência do BusinessUrlService).
 * Qualquer outra forma devolve o par vazio, nunca um deslocamento de
 * segmentos (ex.: `/ba/salvador/pituba` não é cidade "Pituba", UF "SALVADOR").
 */

import type { Location } from '../types';
import type { TerritorialGroupWithMembers } from '@/core/territorial';
import type { ResolvedTerritory } from '@/core/routing/hooks/useResolveTerritoryFromUrl';
import { getStateByCode } from '../data/brazilianStates';
import { isValidSlug } from "@/shared/validation/validators/common.validators";

export interface CityState {
  city: string;
  state: string;
}

const EMPTY: CityState = { city: '', state: '' };
// Nome de cidade exibível (metadata/format): letras, espaços, hífen e
// apóstrofo, sem separador duplicado/nas bordas.
function isCityName(value: string): boolean {
  return value
    .split(/[ '-]/)
    .every((part) => /^\p{L}+$/u.test(part));
}

/**
 * Converte slug para título legível.
 * "nordeste-de-amaralina" → "Nordeste de Amaralina"
 */
function slugToTitle(slug: string): string {
  const LOWERCASE_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o']);
  return slug
    .split('-')
    .map((word, i) =>
      i === 0 || !LOWERCASE_WORDS.has(word)
        ? word.charAt(0).toUpperCase() + word.slice(1)
        : word
    )
    .join(' ');
}

function validPair(city: unknown, state: unknown): CityState {
  if (typeof city !== 'string' || typeof state !== 'string') return EMPTY;
  const cityName = city.trim().replace(/\s+/g, ' ');
  const stateCode = state.trim().toLowerCase();
  if (!isCityName(cityName) || !getStateByCode(stateCode)) return EMPTY;
  return { city: cityName, state: stateCode.toUpperCase() };
}

/**
 * Extrai informações de cidade e estado a partir do geographic_path.
 * /br/ba/salvador/nordeste-de-amaralina → { city: "Salvador", state: "BA" }
 * /ba/salvador/pituba                   → { city: "Salvador", state: "BA" }
 */
export function extractCityStateFromPath(geographicPath: string): CityState {
  if (typeof geographicPath !== 'string') return EMPTY;
  const path = geographicPath.trim();
  if (!path.startsWith('/') || /[\s?#\\%]/.test(path)) return EMPTY;

  const parts = path.split('/').filter(Boolean);
  const segments = parts[0] === 'br' ? parts.slice(1) : parts;
  // <uf>/<cidade> ou <uf>/<cidade>/<bairro>; segmento extra não é truncado.
  if (segments.length < 2 || segments.length > 3) return EMPTY;
  const [stateSlug, citySlug, neighborhoodSlug] = segments;
  if (!getStateByCode(stateSlug) || !isValidSlug(citySlug)) return EMPTY;
  if (neighborhoodSlug !== undefined && !isValidSlug(neighborhoodSlug)) return EMPTY;

  return { city: slugToTitle(citySlug), state: stateSlug.toUpperCase() };
}

/**
 * Obtém informações de cidade e estado a partir de uma Location.
 */
export function getCityStateFromLocation(location: Location): CityState {
  if (!location || typeof location !== 'object') return EMPTY;
  return extractCityStateFromPath(location.geographic_path);
}

/**
 * Obtém informações de cidade e estado a partir de um grupo territorial.
 * Só afirma cidade/UF do grupo quando todos os membros válidos concordam;
 * grupo que cruza cidades não herda a cidade do primeiro membro.
 */
export function getCityStateFromGroup(group: TerritorialGroupWithMembers): CityState {
  if (!group || typeof group !== 'object') return EMPTY;

  const members = Array.isArray(group.members) ? group.members : [];
  const pairs = members
    .map((member) => getCityStateFromLocation(member))
    .filter((pair) => pair.city !== '');
  if (pairs.length > 0) {
    const [first] = pairs;
    return pairs.every((pair) => pair.city === first.city && pair.state === first.state)
      ? first
      : EMPTY;
  }

  // Sem membro comprovável: metadata só vale como par cidade + UF real,
  // nunca String(...) de objeto/número virando nome apresentado.
  const metadata =
    group.metadata && typeof group.metadata === 'object' ? group.metadata : null;
  return metadata ? validPair(metadata.city, metadata.state) : EMPTY;
}

/**
 * Obtém informações de cidade e estado a partir de um território resolvido.
 */
export function getCityStateFromResolved(resolved: ResolvedTerritory): CityState {
  if (!resolved || typeof resolved !== 'object') return EMPTY;

  if (resolved.kind === 'location') {
    return getCityStateFromLocation(resolved.location);
  }
  if (resolved.kind === 'group') {
    return getCityStateFromGroup(resolved.group);
  }
  return EMPTY;
}

/**
 * Formata cidade e estado no padrão "Cidade, UF".
 * { city: "Salvador", state: "BA" } → "Salvador, BA"
 */
export function formatCityState(cityState: CityState): string {
  if (!cityState || typeof cityState !== 'object') return '';
  const pair = validPair(cityState.city, cityState.state);
  return pair.city ? `${pair.city}, ${pair.state}` : '';
}
