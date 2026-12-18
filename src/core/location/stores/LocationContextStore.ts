/**
 * Location Context Store - In-Memory Implementation
 *
 * Única fonte de verdade territorial da aplicação.
 * Agora inclui TerritoryMode ('bairro' | 'cidade' | null).
 *
 * Fail-closed (onda 313B): o SSOT só aceita location ativa com
 * identidade territorial comprovada (id/slug/nome/tipo/caminho
 * coerentes) e modo conhecido; rejeição mantém o território anterior
 * e registra o erro — nunca apresenta território inventado como
 * ativo. O snapshot exposto é cópia congelada e estável (contrato
 * do useSyncExternalStore): mutação externa não corrompe o SSOT.
 */

import { isValidSlug } from '@/shared/validation/validators/common.validators';
import { logger } from '@/shared/utils/logger';
import type { ILocationContextStore } from '../services/ILocationContextStore';
import type { ActiveTerritory, Location, LocationError, TerritoryMode } from '../types';
import { LocationErrorCode, LocationStatus, LocationType } from '../types';

const LOCATION_TYPES = new Set<string>(Object.values(LocationType));
const UF_PATTERN = /^[a-z]{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Caminho territorial comprovado: segmentos slug válidos, último
 * segmento = slug da location e profundidade coerente com o tipo.
 * Aceita o geographic_path (`/br/ba/salvador/barra`) e o caminho
 * público (`/ba/salvador/barra`), as duas representações do SSOT.
 */
function hasProvenTerritoryPath(location: Location): boolean {
  const { geographic_path: path, slug, type } = location;
  if (!isNonEmptyString(path) || !path.startsWith('/') || path.includes('//')) {
    return false;
  }
  const segments = path.split('/').filter(Boolean);
  if (segments.length === 0 || !segments.every((segment) => isValidSlug(segment))) {
    return false;
  }
  if (segments[segments.length - 1] !== slug) {
    return false;
  }
  const territorial =
    segments[0] === 'br' && segments.length > 1 ? segments.slice(1) : segments;
  switch (type) {
    case LocationType.COUNTRY:
      return segments.length === 1 && slug === 'br';
    case LocationType.STATE:
      return territorial.length === 1 && UF_PATTERN.test(territorial[0]);
    case LocationType.CITY:
      return territorial.length === 2 && UF_PATTERN.test(territorial[0]);
    case LocationType.DISTRICT:
    case LocationType.NEIGHBORHOOD:
      return territorial.length >= 3 && UF_PATTERN.test(territorial[0]);
    default:
      return false;
  }
}

function validateActiveLocation(location: unknown): LocationError | null {
  if (!isRecord(location)) {
    return {
      code: LocationErrorCode.INVALID_LOCATION_ID,
      message: 'Location ativa inválida: objeto territorial ausente.',
    };
  }
  if (!isNonEmptyString(location.id)) {
    return {
      code: LocationErrorCode.INVALID_LOCATION_ID,
      message: 'Location ativa inválida: id vazio.',
    };
  }
  if (location.parent_id !== null && !isNonEmptyString(location.parent_id)) {
    return {
      code: LocationErrorCode.INVALID_LOCATION_ID,
      message: `Location ${location.id} inválida: parent_id malformado.`,
    };
  }
  if (!isValidSlug(location.slug)) {
    return {
      code: LocationErrorCode.INVALID_SLUG,
      message: `Location ${location.id} inválida: slug malformado.`,
    };
  }
  if (!isNonEmptyString(location.name)) {
    return {
      code: LocationErrorCode.INVALID_LOCATION_ID,
      message: `Location ${location.id} inválida: nome vazio.`,
    };
  }
  if (typeof location.type !== 'string' || !LOCATION_TYPES.has(location.type)) {
    return {
      code: LocationErrorCode.INVALID_TYPE,
      message: `Location ${location.id} inválida: tipo territorial desconhecido.`,
    };
  }
  if (!isRecord(location.metadata)) {
    return {
      code: LocationErrorCode.INVALID_LOCATION_ID,
      message: `Location ${location.id} inválida: metadata malformada.`,
    };
  }
  if (!hasProvenTerritoryPath(location as unknown as Location)) {
    return {
      code: LocationErrorCode.INVALID_PATH,
      message: `Location ${location.id} inválida: geographic_path incoerente com slug/tipo.`,
    };
  }
  if (location.status !== LocationStatus.ACTIVE) {
    return {
      code: LocationErrorCode.LOCATION_INACTIVE,
      message: `Location ${location.id} is not active`,
    };
  }
  return null;
}

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return value;
  }
  seen.add(value);
  for (const nested of Object.values(value)) {
    deepFreeze(nested, seen);
  }
  return Object.freeze(value);
}

export class LocationContextStore implements ILocationContextStore {
  private activeTerritory: ActiveTerritory = null;
  private territoryMode: TerritoryMode = null;
  private error: LocationError | null = null;
  private listeners: Set<() => void> = new Set();

  getActiveTerritory(): ActiveTerritory {
    return this.activeTerritory;
  }

  getActiveLocation(): Location | null {
    if (!this.activeTerritory) return null;
    return this.activeTerritory.location;
  }

  getTerritoryMode(): TerritoryMode {
    return this.territoryMode;
  }

  setTerritoryMode(mode: TerritoryMode): void {
    if (mode !== 'bairro' && mode !== 'cidade' && mode !== null) {
      this.error = {
        code: LocationErrorCode.INVALID_TYPE,
        message: `Modo territorial inválido: ${String(mode)}`,
      };
      throw Object.assign(new Error(this.error.message), { code: this.error.code });
    }
    if (mode === this.territoryMode) return;
    this.territoryMode = mode;
    this.notify();
  }

  setActiveLocation(location: Location | null): void {
    if (location === null) {
      this.clearActiveTerritory();
      return;
    }

    const validationError = validateActiveLocation(location);
    if (validationError) {
      this.error = validationError;
      throw Object.assign(new Error(validationError.message), {
        code: validationError.code,
      });
    }

    this.error = null;
    this.activeTerritory = deepFreeze({
      type: 'location' as const,
      location: structuredClone(location),
    });
    this.notify();
  }

  clearActiveTerritory(): void {
    if (this.activeTerritory === null && this.territoryMode === null && this.error === null) {
      return;
    }
    this.activeTerritory = null;
    this.territoryMode = null;
    this.error = null;
    this.notify();
  }

  getError(): LocationError | null {
    return this.error;
  }

  subscribe(listener: () => void): () => void {
    if (typeof listener !== 'function') {
      throw new Error('Listener territorial inválido: função esperada.');
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        logger.error('[LocationContextStore] Listener territorial falhou:', error);
      }
    }
  }
}

// Singleton — única fonte de verdade territorial
export const locationContextStore = new LocationContextStore();
