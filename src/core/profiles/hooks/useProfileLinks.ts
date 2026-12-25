/**
 * USE PROFILE LINKS - FASE 4
 * Hook para gerenciar vínculos entre perfis
 * Fonte: ARQUITETURA_MULTI_PERFIL_DEFINITIVA.md v3.0
 */
import { logger } from '@/shared/utils/logger';
import { useState, useEffect, useCallback, useRef } from 'react';
import { ProfileLinksService } from '../services/multi-profile';
import type { ProfileLink, LinkType } from '../services/multi-profile/types';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";


interface ProfileLinksState {
  profileId: string | null;
  links: ProfileLink[];
  loading: boolean;
  error: string | null;
}

export function useProfileLinks(profileId: string | null) {
  // Estado chaveado pelo perfil: ao trocar de perfil, vínculos/erro do
  // anterior nunca são expostos (nem operáveis) sob o novo perfil, e uma
  // leitura tardia do perfil antigo não sobrescreve a lista atual.
  const [state, setState] = useState<ProfileLinksState>({
    profileId,
    links: [],
    loading: Boolean(profileId),
    error: null,
  });
  const requestSeqRef = useRef(0);
  const profileIdRef = useRef(profileId);
  // Atribuição no render (idempotente): efeito passivo deixaria uma janela em
  // que uma mutação antiga ainda se julgaria dona da tela já trocada.
  profileIdRef.current = profileId;

  const loadLinks = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    if (!profileId) {
      setState({ profileId: null, links: [], loading: false, error: null });
      return;
    }

    setState((previous) => ({
      profileId,
      links: previous.profileId === profileId ? previous.links : [],
      loading: true,
      error: null,
    }));

    try {
      const data = await ProfileLinksService.getProfileLinks(profileId);
      if (requestSeqRef.current !== seq) return;
      setState({ profileId, links: data, loading: false, error: null });
    } catch (error: unknown) {
      if (requestSeqRef.current !== seq) return;
      logger.error('Error loading profile links:', error);
      setState((previous) => ({
        profileId,
        links: previous.profileId === profileId ? previous.links : [],
        loading: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível carregar os vínculos.'),
      }));
    }
  }, [profileId]);

  const isCurrentProfile = state.profileId === profileId;
  const links = isCurrentProfile ? state.links : [];
  const loading = isCurrentProfile ? state.loading : Boolean(profileId);
  const error = isCurrentProfile ? state.error : null;

  // Recarrega após mutação só se o perfil exibido ainda é o dono dela (300).
  const reloadIfStillOwner = useCallback(
    async (ownerProfileId: string | null) => {
      if (profileIdRef.current !== ownerProfileId) return;
      await loadLinks();
    },
    [loadLinks],
  );

  const createLink = useCallback(async (
    toProfileId: string,
    linkType: LinkType,
    isPublic: boolean = true,
    displayOrder: number = 0
  ) => {
    if (!profileId) return { success: false, error: 'No profile selected' };

    const result = await ProfileLinksService.createLink(
      profileId,
      toProfileId,
      linkType,
      isPublic,
      displayOrder
    );
    
    if (result.success) {
      await reloadIfStillOwner(profileId);
    }

    return result;
  }, [profileId, reloadIfStillOwner]);

  const updateLink = useCallback(async (
    linkId: string,
    updates: Partial<Pick<ProfileLink, 'is_public' | 'display_order'>>
  ) => {
    const ownerProfileId = profileId;
    const result = await ProfileLinksService.updateLink(linkId, updates);

    if (result.success) {
      await reloadIfStillOwner(ownerProfileId);
    }

    return result;
  }, [profileId, reloadIfStillOwner]);

  const deleteLink = useCallback(async (linkId: string) => {
    const ownerProfileId = profileId;
    const result = await ProfileLinksService.deleteLink(linkId);

    if (result.success) {
      await reloadIfStillOwner(ownerProfileId);
    }

    return result;
  }, [profileId, reloadIfStillOwner]);

  const reorderLinks = useCallback(async (reorderedLinks: Array<{ id: string; display_order: number }>) => {
    const ownerProfileId = profileId;
    const result = await ProfileLinksService.reorderLinks(reorderedLinks);

    if (result.success) {
      await reloadIfStillOwner(ownerProfileId);
    }

    return result;
  }, [profileId, reloadIfStillOwner]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  return {
    links,
    loading,
    error,
    createLink,
    updateLink,
    deleteLink,
    reorderLinks,
    refetch: loadLinks,
  };
}
