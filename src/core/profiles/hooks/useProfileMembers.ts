/**
 * USE PROFILE MEMBERS - FASE 4
 * Hook para gerenciar membros de um perfil
 * Fonte: ARQUITETURA_MULTI_PERFIL_DEFINITIVA.md v3.0
 */
import { logger } from '@/shared/utils/logger';
import { useState, useEffect, useCallback, useRef } from 'react';
import { ProfileMembersService } from '../services/multi-profile';
import type { ProfileMember, ProfileRole } from '../services/multi-profile/types';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";


interface MembersState {
  profileId: string | null;
  members: ProfileMember[];
  loading: boolean;
  error: string | null;
}

export function useProfileMembers(profileId: string | null) {
  // Estado chaveado pelo perfil dono: a Central troca de empresa sem remontar
  // a tela, então leitura de outro perfil nunca pode virar a equipe exibida.
  const [state, setState] = useState<MembersState>({
    profileId,
    members: [],
    loading: Boolean(profileId),
    error: null,
  });
  const latestProfileIdRef = useRef(profileId);
  latestProfileIdRef.current = profileId;
  const requestRef = useRef(0);

  const loadMembers = useCallback(async () => {
    const ownerProfileId = profileId;
    // Recarga de mutação concluída após a troca pertence ao perfil anterior:
    // não cancela nem sobrescreve a leitura do perfil atual.
    if (ownerProfileId !== latestProfileIdRef.current) return;
    const request = ++requestRef.current;

    if (!ownerProfileId) {
      setState({ profileId: null, members: [], loading: false, error: null });
      return;
    }

    setState((previous) => ({
      profileId: ownerProfileId,
      members: previous.profileId === ownerProfileId ? previous.members : [],
      loading: true,
      error: null,
    }));

    const isCurrent = () =>
      request === requestRef.current &&
      ownerProfileId === latestProfileIdRef.current;

    try {
      const result = await ProfileMembersService.getProfileMembersResult(ownerProfileId);
      if (!isCurrent()) return;

      if (!result.success) {
        setState({
          profileId: ownerProfileId,
          members: [],
          loading: false,
          error: getFriendlyErrorMessage(result.error, 'Não foi possível carregar os membros.'),
        });
        return;
      }

      setState({
        profileId: ownerProfileId,
        members: result.data ?? [],
        loading: false,
        error: null,
      });
    } catch (error: unknown) {
      if (!isCurrent()) return;
      logger.error('Error loading profile members:', error);
      setState({
        profileId: ownerProfileId,
        members: [],
        loading: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível carregar os membros.'),
      });
    }
  }, [profileId]);

  const isCurrentProfile = state.profileId === profileId;
  const members = isCurrentProfile ? state.members : [];
  const loading = isCurrentProfile ? state.loading : Boolean(profileId);
  const error = isCurrentProfile ? state.error : null;

  const addMember = useCallback(async (userId: string, role: ProfileRole = 'member') => {
    if (!profileId) return { success: false, error: 'No profile selected' };

    const result = await ProfileMembersService.addMember(profileId, userId, role);
    
    if (result.success) {
      await loadMembers();
    }

    return result;
  }, [profileId, loadMembers]);

  const inviteMemberByEmail = useCallback(async (email: string, role: ProfileRole = 'member') => {
    if (!profileId) return { success: false, error: 'No profile selected' };

    const result = await ProfileMembersService.inviteMemberByEmail(profileId, email, role);

    if (result.success) {
      await loadMembers();
    }

    return result;
  }, [profileId, loadMembers]);

  const removeMember = useCallback(async (userId: string) => {
    if (!profileId) return { success: false, error: 'No profile selected' };

    const result = await ProfileMembersService.removeMember(profileId, userId);
    
    if (result.success) {
      await loadMembers();
    }

    return result;
  }, [profileId, loadMembers]);

  const updateRole = useCallback(async (userId: string, newRole: ProfileRole) => {
    if (!profileId) return { success: false, error: 'No profile selected' };

    const result = await ProfileMembersService.updateMemberRole(profileId, userId, newRole);
    
    if (result.success) {
      await loadMembers();
    }

    return result;
  }, [profileId, loadMembers]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  // Antes do efeito da troca rodar, o estado ainda é do perfil anterior:
  // expõe carregando/vazio provado, nunca a equipe da outra empresa.
  const isOwnerState = state.profileId === profileId;

  return {
    members: isOwnerState ? state.members : [],
    loading: isOwnerState ? state.loading : Boolean(profileId),
    error: isOwnerState ? state.error : null,
    addMember,
    inviteMemberByEmail,
    removeMember,
    updateRole,
    refetch: loadMembers,
  };
}
