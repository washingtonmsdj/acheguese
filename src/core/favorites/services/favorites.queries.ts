/**
 * ⭐ FAVORITES QUERIES - Operações de leitura (SSOT)
 *
 * Profile-to-profile favorites were retired in G6 after both legacy tables were
 * proven empty and dropped. Business/entity favorites remain on their canonical
 * stores.
 */

import { logger } from "@/shared/utils/logger";
import { trackError } from "@/shared/utils/errorTracking";
import { BusinessFavoriteStore } from "./BusinessFavoriteStore";
import {
  resolveBusinessDataIdFromProfile,
  resolveBusinessProfileIdsByDataIds,
} from "./businessFavoriteAdapters";

/**
 * Verificar se um negócio é favorito do usuário.
 */
export async function isBusinessFavorited(
  businessId: string,
): Promise<boolean> {
  try {
    const businessDataId = await resolveBusinessDataIdFromProfile(businessId);

    if (!businessDataId) return false;

    return await BusinessFavoriteStore.isFavorited(businessDataId);
  } catch (error) {
    logger.error(
      "[favorites.queries] Error checking if business is favorited:",
      error,
    );
    trackError(error as Error, {
      component: "favorites.queries",
      action: "isBusinessFavorited",
      metadata: { businessId },
    });
    throw error;
  }
}

/**
 * Contrato do RPC de favoritos do usuario atual: `p_limit` entre 1 e
 * 100 e `p_offset` entre 0 e 10000 (ordenação estável created_at/id DESC).
 * A leitura completa pagina até a página curta; se a última janela
 * alcançável vier cheia, a completude não é comprovável e a leitura falha
 * em vez de devolver uma lista truncada como se fosse o todo.
 */
const FAVORITES_PAGE_SIZE = 100;
const FAVORITES_MAX_OFFSET = 10_000;

/**
 * Buscar IDs dos negócios favoritados pelo usuário atual.
 */
export async function getCurrentUserBusinessFavorites(): Promise<string[]> {
  try {
    const businessDataIds: string[] = [];
    const seen = new Set<string>();

    for (
      let offset = 0;
      offset <= FAVORITES_MAX_OFFSET;
      offset += FAVORITES_PAGE_SIZE
    ) {
      const page = await BusinessFavoriteStore.list({
        limit: FAVORITES_PAGE_SIZE,
        offset,
      });

      if (page.length > FAVORITES_PAGE_SIZE) {
        throw new Error(
          "Pagina de favoritos maior que o limite contratado pelo servidor",
        );
      }

      for (const favorite of page) {
        if (!seen.has(favorite.business_id)) {
          seen.add(favorite.business_id);
          businessDataIds.push(favorite.business_id);
        }
      }

      if (page.length < FAVORITES_PAGE_SIZE) {
        return await resolveBusinessProfileIdsByDataIds(businessDataIds);
      }

      if (offset === FAVORITES_MAX_OFFSET) {
        throw new Error(
          "Favoritos excedem a janela paginavel do servidor; leitura incompleta",
        );
      }
    }

    throw new Error("Leitura de favoritos nao concluiu a paginacao");
  } catch (error) {
    logger.error(
      "[favorites.queries] Error getting user business favorites:",
      error,
    );
    trackError(error as Error, {
      component: "favorites.queries",
      action: "getCurrentUserBusinessFavorites",
    });
    throw error;
  }
}
