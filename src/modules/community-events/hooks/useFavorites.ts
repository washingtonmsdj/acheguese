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
  // Erro de carga ≠ lista vazia: sem isto, falha virava "nenhum favorito"
  // e o toggle salvava às cegas sobre um estado desconhecido.
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { activeProfile } = useSessionContext();
  const profileIdRef = useRef<string | undefined>(activeProfile?.id);
  profileIdRef.current = activeProfile?.id;
  const favoritesRef = useRef<string[]>(favorites);
  favoritesRef.current = favorites;
  const loadErrorRef = useRef(loadError);
  loadErrorRef.current = loadError;

  useEffect(() => {
    let mounted = true;

    async function loadFavorites() {
      if (!activeProfile?.id) {
        setFavorites([]);
        setLoadError(false);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const favoriteEventIds = await EventEngagementService.getFavoriteEventIds();
        if (mounted) {
          setFavorites(normalizeFavoriteIds(favoriteEventIds));
          setLoadError(false);
        }
      } catch (error) {
        // Mantém a última lista conhecida (stale) e sinaliza o erro;
        // nunca esvazia fingindo que o usuário não tem favoritos.
        logger.error('useFavorites.loadFavorites', error);
        if (mounted) setLoadError(true);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    loadFavorites();

    return () => {
      mounted = false;
    };
  }, [activeProfile?.id, reloadKey]);

  const reloadFavorites = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const isFavorited = useCallback((eventId: string) => favorites.includes(eventId), [favorites]);

  const addFavorite = useCallback(async (eventId: string) => {
    const profileId = activeProfile?.id;
    // Ref, não closure: clique duplo rápido não duplica nem chama 2x.
    if (!profileId || favoritesRef.current.includes(eventId)) return;
    if (loadErrorRef.current) {
      // Estado desconhecido: não salva às cegas nem finge sucesso.
      setActionError('Não foi possível confirmar seus favoritos. Tente recarregar antes de salvar.');
      return;
    }

    setActionError(null);
    setFavorites((prev) => addFavoriteId(prev, eventId));
    try {
      await EventEngagementService.addFavorite(eventId);
    } catch (error) {
      if (profileIdRef.current === profileId) {
        setFavorites((prev) => removeFavoriteId(prev, eventId));
        setActionError('Não foi possível salvar este favorito. Tente novamente.');
      }
      logger.error('useFavorites.addFavorite', error);
    }
  }, [activeProfile?.id]);

  const removeFavorite = useCallback(async (eventId: string) => {
    const profileId = activeProfile?.id;
    if (!profileId) return;

    const previousIndex = favoritesRef.current.indexOf(eventId);
    setActionError(null);
    setFavorites((prev) => removeFavoriteId(prev, eventId));
    try {
      await EventEngagementService.removeFavorite(eventId);
    } catch (error) {
      // Rollback cirúrgico: recoloca só este id, sem desfazer mudança paralela.
      if (profileIdRef.current === profileId) {
        if (previousIndex >= 0) {
          setFavorites((prev) => restoreFavoriteId(prev, eventId, previousIndex));
        }
        setActionError('Não foi possível remover este favorito. Tente novamente.');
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
    setActionError(null);
    setFavorites([]);
    try {
      await EventEngagementService.clearFavorites();
    } catch (error) {
      if (profileIdRef.current === profileId) {
        setFavorites((prev) => restoreClearedFavorites(prev, previousFavorites));
        setActionError('Não foi possível limpar seus favoritos. Tente novamente.');
      }
      logger.error('useFavorites.clearFavorites', error);
    }
  }, [activeProfile?.id]);

  return {
    favorites,
    isLoading,
    loadError,
    actionError,
    reloadFavorites,
    isFavorited,
    toggleFavorite,
    addFavorite,
    removeFavorite,
    clearFavorites,
    count: favorites.length,
  };
}
