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


interface ProfileMembersState {
  profileId: string | null;
  members: ProfileMember[];
  loading: boolean;
  error: string | null;
}

export function useProfileMembers(profileId: string | null) {
  // Estado chaveado pelo perfil: membros/erro do perfil anterior nunca são
  // expostos sob o novo perfil (a lista alimenta canManageAccess), e uma
  // leitura tardia do perfil antigo não sobrescreve a lista atual.
  const [state, setState] = useState<ProfileMembersState>({
    profileId,
    members: [],
    loading: Boolean(profileId),
    error: null,
  });
  const requestSeqRef = useRef(0);

  const loadMembers = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    if (!profileId) {
      setState({ profileId: null, members: [], loading: false, error: null });
      return;
    }

    setState((previous) => ({
      profileId,
      members: previous.profileId === profileId ? previous.members : [],
      loading: true,
      error: null,
    }));

    try {
      const result = await ProfileMembersService.getProfileMembersResult(profileId);
      if (requestSeqRef.current !== seq) return;

      if (!result.success) {
        setState({
          profileId,
          members: [],
          loading: false,
          error: getFriendlyErrorMessage(result.error, 'Não foi possível carregar os membros.'),
        });
        return;
      }

      setState({
        profileId,
        members: result.data ?? [],
        loading: false,
        error: null,
      });
    } catch (error: unknown) {
      if (requestSeqRef.current !== seq) return;
      logger.error('Error loading profile members:', error);
      setState({
        profileId,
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

  return {
    members,
    loading,
    error,
    addMember,
    inviteMemberByEmail,
    removeMember,
    updateRole,
    refetch: loadMembers,
  };
}
