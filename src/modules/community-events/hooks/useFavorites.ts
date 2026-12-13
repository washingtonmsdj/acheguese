import { useCallback, useEffect, useRef, useState } from 'react';
import { useSessionContext } from '@/core/session';
import { logger } from '@/shared/utils/logger';
import { EventEngagementService } from '@/core/community-events/services/EventEngagementService';
import {
  addFavoriteId,
  normalizeFavoriteIds,
  removeFavoriteId,
  restoreClearedFavorites,
  restoreFavoriteId,
} from '../utils/favoriteIds';

export function useFavorites() {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { activeProfile } = useSessionContext();
  const profileIdRef = useRef<string | undefined>(activeProfile?.id);
  profileIdRef.current = activeProfile?.id;
  const favoritesRef = useRef<string[]>(favorites);
  favoritesRef.current = favorites;

  useEffect(() => {
    let mounted = true;

    async function loadFavorites() {
      if (!activeProfile?.id) {
        setFavorites([]);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const favoriteEventIds = await EventEngagementService.getFavoriteEventIds();
        if (mounted) {
          setFavorites(normalizeFavoriteIds(favoriteEventIds));
        }
      } catch (error) {
        // Falha de carga não trava a tela em loading nem inventa favorito.
        logger.error('useFavorites.loadFavorites', error);
        if (mounted) setFavorites([]);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    loadFavorites();

    return () => {
      mounted = false;
    };
  }, [activeProfile?.id]);

  const isFavorited = useCallback((eventId: string) => favorites.includes(eventId), [favorites]);

  const addFavorite = useCallback(async (eventId: string) => {
    const profileId = activeProfile?.id;
    // Ref, não closure: clique duplo rápido não duplica nem chama 2x.
    if (!profileId || favoritesRef.current.includes(eventId)) return;

    setFavorites((prev) => addFavoriteId(prev, eventId));
    try {
      await EventEngagementService.addFavorite(eventId);
    } catch (error) {
      if (profileIdRef.current === profileId) {
        setFavorites((prev) => removeFavoriteId(prev, eventId));
      }
      logger.error('useFavorites.addFavorite', error);
    }
  }, [activeProfile?.id]);

  const removeFavorite = useCallback(async (eventId: string) => {
    const profileId = activeProfile?.id;
    if (!profileId) return;

    const previousIndex = favoritesRef.current.indexOf(eventId);
    setFavorites((prev) => removeFavoriteId(prev, eventId));
    try {
      await EventEngagementService.removeFavorite(eventId);
    } catch (error) {
      // Rollback cirúrgico: recoloca só este id, sem desfazer mudança paralela.
      if (profileIdRef.current === profileId && previousIndex >= 0) {
        setFavorites((prev) => restoreFavoriteId(prev, eventId, previousIndex));
      }
      logger.error('useFavorites.removeFavorite', error);
    }
  }, [activeProfile?.id]);

  const toggleFavorite = useCallback(async (eventId: string) => {
    if (favoritesRef.current.includes(eventId)) {
      await removeFavorite(eventId);
      return;
    }

    await addFavorite(eventId);
  }, [addFavorite, removeFavorite]);

  const clearFavorites = useCallback(async () => {
    const profileId = activeProfile?.id;
    if (!profileId) return;

    const previousFavorites = favoritesRef.current;
    setFavorites([]);
    try {
      await EventEngagementService.clearFavorites();
    } catch (error) {
      if (profileIdRef.current === profileId) {
        setFavorites((prev) => restoreClearedFavorites(prev, previousFavorites));
      }
      logger.error('useFavorites.clearFavorites', error);
    }
  }, [activeProfile?.id]);

  return {
    favorites,
    isLoading,
    isFavorited,
    toggleFavorite,
    addFavorite,
    removeFavorite,
    clearFavorites,
    count: favorites.length,
  };
}
