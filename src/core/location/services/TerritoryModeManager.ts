/**
 * TerritoryModeManager - SSOT para logica de modo territorial.
 *
 * Regras fundamentais:
 * 1. Seletor muda manualmente quando o usuario clica nele.
 * 2. Seletor muda automaticamente apenas quando usuario em "Meu Bairro"
 *    navega para outro bairro da mesma cidade.
 * 3. Nesse caso, o modo alterna para "Minha Cidade" porque o bairro
 *    residencial do usuario e fixo.
 * 4. Modo cidade nunca muda automaticamente.
 * 5. Visitantes sempre tem modo null.
 */
import { parsePublicTerritoryPath } from '@/core/routing/utils/publicTerritoryPath';
import { isValidSlug } from '@/shared/validation/validators/common.validators';
import { logger } from '@/shared/utils/logger';

import type { Location, TerritoryMode } from '../types';

type HomeAnchor = { geographic_path?: string; path?: string } | null;

interface ProvenTerritory {
  state: string;
  city: string;
  territorySlug?: string;
}

/**
 * Território só é comprovado com UF de 2 letras e slugs válidos.
 * Sem prova, nenhum modo é forçado (fail-closed).
 */
function proveTerritory(
  parsed: ReturnType<typeof parsePublicTerritoryPath>,
): ProvenTerritory | null {
  const { state, city, territorySlug } = parsed;
  if (!state || !/^[a-z]{2}$/.test(state)) return null;
  if (!isValidSlug(city)) return null;
  if (territorySlug !== undefined && !isValidSlug(territorySlug)) return null;
  return { state, city, territorySlug };
}

/** Âncora da casa: path público (/uf/cidade/bairro) ou geographic_path (/br/uf/...). */
function proveHomeAnchor(anchor: HomeAnchor): ProvenTerritory | null {
  const rawPath = anchor?.geographic_path ?? anchor?.path;
  if (!rawPath) return null;
  const segments = rawPath.split('/').filter(Boolean);
  const publicSegments = segments[0] === 'br' ? segments.slice(1) : segments;
  return proveTerritory(parsePublicTerritoryPath(`/${publicSegments.join('/')}`));
}

export interface MismatchInfo {
  reason: string;
  currentMode?: TerritoryMode;
  suggestedMode?: TerritoryMode;
}

export class TerritoryModeManager {
  /**
   * Verifica se deve alternar de modo bairro para cidade baseado na URL.
   *
   * Regra: se usuario esta em modo bairro e a URL aponta para outro bairro,
   * alterna para modo cidade. O bairro residencial do usuario nao deve ser
   * substituido por navegacao contextual.
   */
  static shouldForceModeToCityFromUrl(
    pathname: string,
    homeDistrict: { geographic_path?: string; path?: string } | null,
    homeCity: { geographic_path?: string; path?: string } | null,
  ): boolean {
    const district = proveHomeAnchor(homeDistrict);
    const city = proveHomeAnchor(homeCity);
    // Casa sem bairro comprovado, ou cidade divergente do bairro: não força.
    if (!district?.territorySlug || !city || city.territorySlug) return false;
    if (district.state !== city.state || district.city !== city.city) return false;

    // URL canônica: /uf/cidade/bairro/modulo (parser SSOT distingue
    // módulo de nível cidade de bairro; module-first é legado rejeitado).
    // Segmento territorial fora da forma canônica (ex.: maiúsculas) não
    // é URL canônica: builders normalizam entrada, mas navegar para
    // /Pituba não força modo — quem canonicaliza é o roteador.
    const rawSegments = pathname.split('/').filter(Boolean);
    if (
      rawSegments
        .slice(0, 3)
        .some((segment) => segment !== segment.toLowerCase())
    ) {
      return false;
    }
    const url = proveTerritory(parsePublicTerritoryPath(pathname));
    if (!url?.territorySlug) return false;

    // Só outro bairro da mesma cidade força; homônimo de outra
    // cidade/UF e o próprio bairro nunca forçam.
    if (url.state !== district.state || url.city !== district.city) return false;
    if (url.territorySlug === district.territorySlug) return false;

    logger.debug(`[TerritoryModeManager] URL bairro (${url.territorySlug}) diferente do usuario (${district.territorySlug})`);
    return true;
  }

  static isValidMode(
    mode: TerritoryMode,
    hasHome: boolean,
    homeDistrict: Location | null,
  ): boolean {
    if (!hasHome) return mode === null;
    if (!homeDistrict && mode === 'bairro') return false;
    return true;
  }

  static getModeName(mode: TerritoryMode, hasHome: boolean): string {
    if (!hasHome) return 'Cidade';
    if (mode === 'bairro') return 'Meu Bairro';
    return 'Minha Cidade';
  }
}