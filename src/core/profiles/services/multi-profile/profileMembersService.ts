/**
 * PROFILE MEMBERS SERVICE - FASE 3
 * Service layer para gestão de membros de perfis
 * Fonte: ARQUITETURA_MULTI_PERFIL_DEFINITIVA.md v3.0
 */
import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import { SessionService } from '@/core/session/services/SessionService';
import { ProfileRpcService } from '../ProfileRpcService';
import type { ProfileMember, ProfileRole, ServiceResponse } from './types';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
<<<<<<< ours
import {
  inviteFailureMessage,
  inviteSuccessMessage,
  isValidInviteEmail,
  normalizeInviteEmail,
  type InviteRole,
} from "./profileInviteFlow";
=======
import { immediateAccessGrantMessage } from './profileMemberAccess';

/** Resultado do convite: o servidor concede acesso ativo na hora (sem aceite). */
export interface ProfileInviteResult {
  success: boolean;
  accessState: 'active';
  acceptanceRequired: false;
  message: string;
}
>>>>>>> theirs


export class ProfileMembersService {
  /**
   * Leitura canônica de membros preservando erro para read models que precisam
   * distinguir perfil sem membros de falha de infraestrutura.
   */
  static async getProfileMembersResult(
    profileId: string,
  ): Promise<ServiceResponse<ProfileMember[]>> {
    try {
      const { data, error } = await supabase.rpc(
        'list_profile_access_members',
        { p_profile_id: profileId },
      );

      if (error) throw error;

      return {
        success: true,
        data: (data || []) as ProfileMember[],
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível carregar os membros.'),
      };
    }
  }

  /**
   * Listar membros de um perfil (via RLS)
   */
  static async getProfileMembers(profileId: string): Promise<ProfileMember[]> {
    const result = await this.getProfileMembersResult(profileId);
    if (!result.success) {
      logger.error('Error fetching profile members:', result.error);
      return [];
    }

    return result.data ?? [];
  }

  /**
   * Read model batch canônico para contagem de memberships por perfil.
   */
  static async getProfileMemberCounts(
    profileIds: string[],
  ): Promise<ServiceResponse<Map<string, number>>> {
    try {
      const uniqueProfileIds = [...new Set(profileIds.filter(Boolean))];
      if (uniqueProfileIds.length === 0) {
        return { success: true, data: new Map() };
      }

      const { data, error } = await supabase
        .from('profile_members')
        .select('profile_id')
        .in('profile_id', uniqueProfileIds);

      if (error) throw error;

      const counts = new Map<string, number>();
      for (const row of (data || []) as Array<{ profile_id: string }>) {
        counts.set(row.profile_id, (counts.get(row.profile_id) ?? 0) + 1);
      }

      return { success: true, data: counts };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível contar os membros.'),
      };
    }
  }

  /**
   * Adicionar membro a um perfil (via RLS)
   */
  static async addMember(
    profileId: string,
    userId: string,
    role: ProfileRole = 'member'
  ): Promise<ServiceResponse<ProfileMember>> {
    try {
      const currentUser = await SessionService.getCurrentUser();
      
      const { data, error } = await supabase
        .from('profile_members')
        .insert({
          profile_id: profileId,
          user_id: userId,
          role,
          invited_by: currentUser?.id,
        })
        .select()
        .single();

      if (error) throw error;

      return {
        success: true,
        data: data as ProfileMember,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível adicionar o membro.'),
      };
    }
  }

  /**
   * Convida membro por email usando RPC transacional
   */
  static async inviteMemberByEmail(
    profileId: string,
    email: string,
    role: ProfileRole = 'member',
<<<<<<< ours
  ): Promise<ServiceResponse<{ success: boolean; message?: string }>> {
    // Sem migration não há aceite: a API concede acesso imediato. O cliente
    // valida antes, nunca repete o erro cru do servidor (oráculo de
    // enumeração de contas) e nunca chama isso de "convite pendente".
    // Ver profileInviteFlow.ts para o bloqueio de servidor declarado.
    const normalizedEmail = normalizeInviteEmail(email);
    if (!isValidInviteEmail(normalizedEmail)) {
      return { success: false, error: 'Digite um e-mail válido.' };
    }
    if (role !== 'member' && role !== 'admin') {
      return { success: false, error: 'Nível de acesso inválido para convite.' };
    }
    const inviteRole: InviteRole = role;
=======
  ): Promise<ServiceResponse<ProfileInviteResult>> {
>>>>>>> theirs
    try {
      const result = await ProfileRpcService.inviteMemberByEmail<{
        success?: boolean;
        error?: string;
        message?: string;
      }>(profileId, normalizedEmail, inviteRole);
      if (!result.success) {
        return { success: false, error: inviteFailureMessage() };
      }

      // O RPC grava is_active=true de imediato (sem pendente/aceite/recusa);
      // nao repassar a mensagem crua do servidor nem fingir convite pendente.
      return {
        success: true,
        data: {
          success: true,
<<<<<<< ours
          message: inviteSuccessMessage(normalizedEmail, inviteRole),
=======
          accessState: 'active',
          acceptanceRequired: false,
          message: immediateAccessGrantMessage(role),
>>>>>>> theirs
        },
      };
    } catch {
      return { success: false, error: inviteFailureMessage() };
    }
  }

  /**
   * Remover membro de um perfil (via RLS)
   */
  static async removeMember(profileId: string, userId: string): Promise<ServiceResponse<void>> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e o membro
      // continua no perfil — sucesso falso. Confirmar a linha afetada.
      const { data, error } = await supabase
        .from('profile_members')
        .delete()
        .eq('profile_id', profileId)
        .eq('user_id', userId)
        .select('profile_id');

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) {
        return { success: false, error: 'Membro nao encontrado ou sem permissao para remover' };
      }

      return { success: true };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível remover o membro.'),
      };
    }
  }

  /**
   * Atualizar role de um membro (via RLS)
   */
  static async updateMemberRole(
    profileId: string,
    userId: string,
    newRole: ProfileRole
  ): Promise<ServiceResponse<ProfileMember>> {
    try {
      const { data, error } = await supabase
        .from('profile_members')
        .update({ role: newRole })
        .eq('profile_id', profileId)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) throw error;

      return {
        success: true,
        data: data as ProfileMember,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível atualizar a função do membro.'),
      };
    }
  }

  /**
   * Resolve a role operacional ativa preservando erro de infraestrutura para
   * consumidores que precisam distinguir "sem membership" de "consulta falhou".
   */
  static async getActiveRoleResult(
    profileId: string,
    userId?: string,
  ): Promise<ServiceResponse<ProfileRole | null>> {
    try {
      let targetUserId = userId;

      if (!targetUserId) {
        const currentUser = await SessionService.getCurrentUser();
        if (!currentUser) {
          return { success: true, data: null };
        }
        targetUserId = currentUser.id;
      }

      const { data, error } = await supabase
        .from('profile_members')
        .select('role')
        .eq('profile_id', profileId)
        .eq('user_id', targetUserId)
        .eq('is_active', true)
        .maybeSingle();

      if (error) throw error;

      const role = data?.role as ProfileRole | undefined;
      return {
        success: true,
        data:
          role === 'owner' || role === 'admin' || role === 'member'
            ? role
            : null,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível verificar sua função no perfil.'),
      };
    }
  }

  /**
   * Resolve a role operacional ativa de um membro.
   *
   * Invariante de autoridade: memberships inativas não concedem gestão.
   * Mantém o runtime alinhado a private.can_manage_profile no banco.
   */
  static async getActiveRole(
    profileId: string,
    userId?: string,
  ): Promise<ProfileRole | null> {
    const result = await this.getActiveRoleResult(profileId, userId);
    if (!result.success) {
      logger.error('Error resolving active profile membership role:', result.error);
      return null;
    }

    return result.data ?? null;
  }

  /**
   * Verificar se usuário é owner ativo de um perfil.
   */
  static async isOwner(profileId: string, userId?: string): Promise<boolean> {
    return (await this.getActiveRole(profileId, userId)) === 'owner';
  }

  /**
   * Verificar se usuário é owner/admin ativo de um perfil.
   */
  static async isManager(profileId: string, userId?: string): Promise<boolean> {
    const role = await this.getActiveRole(profileId, userId);
    return role === 'owner' || role === 'admin';
  }
}

