/**
 * LastTerritoryStore
 *
 * Lightweight singleton that stores the last resolved territorial context.
 * It is fed by TerritorialLayout and consumed by header/sidebar URL helpers.
 *
 * Fail-closed: só território provado entra — nome com letra e baseUrl pública
 * canônica `/:uf/:cidade[/:territorio]` com UF real (SSOT brazilianStates),
 * slugs estritos (SSOT isValidSlug) e terceiro segmento que não seja módulo.
 * Entrada/storage não provados nunca viram território afirmado na navegação;
 * veneno persistido é removido na hidratação.
 */

import { getStateByCode } from "@/core/location/data/brazilianStates";
import { APP_MODULE_SLUGS } from "@/shared/config/moduleSlugs";
import { isValidSlug } from "@/shared/validation/validators/common.validators";

const STORAGE_KEY = "achegue:last_territory";

export interface LastTerritory {
  name: string;
  baseUrl: string;
}

const MODULE_SEGMENT_SET = new Set<string>(Object.values(APP_MODULE_SLUGS));

function proveLastTerritory(value: unknown): LastTerritory | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const { name, baseUrl } = value as Record<string, unknown>;

  if (typeof name !== "string" || typeof baseUrl !== "string") return null;
  const provenName = name.trim().replace(/\s+/g, " ");
  if (
    !provenName ||
    provenName === "undefined" ||
    provenName === "null" ||
    !/\p{L}/u.test(provenName)
  ) {
    return null;
  }

  // Forma pública canônica exata: sem query/hash, sem barra final, sem
  // segmentos vazios/relativos e sem forma geográfica (/br/...) ou externa.
  if (!baseUrl.startsWith("/") || baseUrl.endsWith("/")) return null;
  const parts = baseUrl.slice(1).split("/");
  if (parts.length < 2 || parts.length > 3) return null;
  const [state, city, territorySlug] = parts;
  if (!/^[a-z]{2}$/.test(state) || !getStateByCode(state)) return null;
  if (!isValidSlug(city)) return null;
  if (
    territorySlug !== undefined &&
    (!isValidSlug(territorySlug) || MODULE_SEGMENT_SET.has(territorySlug))
  ) {
    return null;
  }

  return Object.freeze({ name: provenName, baseUrl });
}

class LastTerritoryStoreClass {
  private current: LastTerritory | null = null;
  private hydrated = false;
  private listeners: Set<() => void> = new Set();

  private hydrate(): void {
    if (this.hydrated) return;
    this.hydrated = true;

    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;

      let parsed: unknown = null;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
      const proven = proveLastTerritory(parsed);
      if (proven) {
        this.current = proven;
      } else {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage failures and keep in-memory state only.
    }
  }

  get(): LastTerritory | null {
    this.hydrate();
    return this.current;
  }

  set(territory: LastTerritory): void {
    // A gravação explícita é autoritativa; não deixe uma hidratação posterior
    // sobrescrever o valor recém-escolhido pelo usuário.
    this.hydrated = true;

    const proven = proveLastTerritory(territory);
    if (!proven) return;

    if (
      this.current?.baseUrl === proven.baseUrl &&
      this.current?.name === proven.name
    ) {
      return;
    }

    this.current = proven;

    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(proven));
    } catch {
      // Ignore storage failures and keep in-memory state only.
    }

    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // Um assinante quebrado não bloqueia os demais nem a gravação.
      }
    });
  }

  subscribe(listener: () => void): () => void {
    this.hydrate();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const lastTerritoryStore = new LastTerritoryStoreClass();
