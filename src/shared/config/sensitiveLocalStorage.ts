import { GEOLOCATION_RUNTIME } from "./geolocation";

/**
 * SSOT das chaves de localStorage com dado pessoal persistido no aparelho.
 *
 * Quem grava (busca, gastronomia, geolocalização) e quem limpa no logout
 * (core/session) importam daqui: nenhuma chave sensível pode nascer fora
 * deste registro, senão ela sobrevive ao logout e vaza para a próxima
 * pessoa que usar o mesmo aparelho/navegador.
 */
export const SEARCH_HISTORY_STORAGE_KEY = "search_history";
export const SEARCH_HISTORY_SCOPED_STORAGE_PREFIX = "search_history:";
export const DELIVERY_DESTINATION_STORAGE_KEY =
  "gastronomy.delivery_destination.v1";

/**
 * Remove o estado local sensível ao encerrar a sessão: histórico de busca
 * (global e por escopo comunidade/território), destino de entrega salvo
 * (rua, número, complemento, referência e coordenadas) e cache de
 * geolocalização precisa. Preferências do aparelho (tema, acessibilidade,
 * consentimento) não são dado da conta e permanecem.
 *
 * Best-effort: storage bloqueado não pode impedir o logout em memória.
 */
export function clearSensitiveLocalStateOnSignOut(): void {
  if (typeof window === "undefined") return;

  try {
    const storage = window.localStorage;
    const scopedSearchKeys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(SEARCH_HISTORY_SCOPED_STORAGE_PREFIX)) {
        scopedSearchKeys.push(key);
      }
    }

    storage.removeItem(SEARCH_HISTORY_STORAGE_KEY);
    for (const key of scopedSearchKeys) {
      storage.removeItem(key);
    }
    storage.removeItem(DELIVERY_DESTINATION_STORAGE_KEY);
    storage.removeItem(GEOLOCATION_RUNTIME.cacheKey);
  } catch {
    // Restricted browser storage must not prevent a safe in-memory sign-out.
  }
}
