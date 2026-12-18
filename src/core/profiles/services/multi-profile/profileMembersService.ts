/**
 * PROFILE MEMBERS SERVICE - FASE 3
 * Service layer para gestão de membros de perfis
 * Fonte: ARQUITETURA_MULTI_PERFIL_DEFINITIVA.md v3.0
 */
import { supabase } from '@/integrations/supabase';
import { SessionService } from '@/core/session/services/SessionService';
import { ProfileRpcService } from '../ProfileRpcService';
import type { ProfileMember, ProfileRole, ServiceResponse } from './types';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";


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
   * Listar membros de um perfil (via RLS).
   *
   * Falhas são propagadas: [] significa uma leitura válida sem membros,
   * nunca uma consulta que falhou (erro ≠ vazio).
   */
  static async getProfileMembers(profileId: string): Promise<ProfileMember[]> {
    const result = await this.getProfileMembersResult(profileId);
    if (!result.success) {
      throw new Error(result.error || 'Não foi possível carregar os membros.');
    }

    return result.data ?? [];
  }

  /**
   * Read model batch canônico para contagem de memberships por perfil.
   *
   * Só membership ativa provada conta: mesma invariante de
   * `getActiveRoleResult` ("memberships inativas não concedem gestão") —
   * acesso inativo não é membro da equipe. Filtro na query e conferência
   * `is_active === true` na linha; ausência de `data` sem erro não prova
   * zero, então falha em vez de fabricar contagem vazia (erro ≠ zero).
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
        .select('profile_id, is_active')
        .in('profile_id', uniqueProfileIds)
        .eq('is_active', true);

      if (error) throw error;
      if (!Array.isArray(data)) {
        throw new Error('Contagem de membros sem dados confirmados.');
      }

      const requested = new Set(uniqueProfileIds);
      const counts = new Map<string, number>();
      for (const row of data as Array<{
        profile_id: string;
        is_active: boolean | null;
      }>) {
        if (row.is_active !== true || !requested.has(row.profile_id)) continue;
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
   * Invariante de propriedade: `owner` só nasce/morre na transferência
   * transacional (transferOwnership), que rebaixa o dono anterior a Gestor.
   * Adicionar/promover/convite direto criaria um segundo owner sem tocar
   * `profiles.user_id`; remover/rebaixar o owner deixaria o perfil sem dono.
   * A UI já restringe as opções — a guarda vive aqui, no SSOT do serviço,
   * para nenhum chamador furar o invariante.
   */
  private static editableRoleError(role: ProfileRole): string | null {
    if (role === 'owner') {
      return 'Propriedade só muda pela transferência de propriedade.';
    }
    if (role !== 'admin' && role !== 'member') {
      return 'Função de acesso não reconhecida.';
    }
    return null;
  }

  private static async ownerTargetError(
    profileId: string,
    userId: string,
  ): Promise<string | null> {
    const { data, error } = await supabase
      .from('profile_members')
      .select('role')
      .eq('profile_id', profileId)
      .eq('user_id', userId)
      .maybeSingle();

    // Erro de leitura não é "não é owner": sem prova, não muta.
    if (error) throw error;
    return data?.role === 'owner'
      ? 'O proprietário não pode ser removido nem rebaixado; transfira a propriedade antes.'
      : null;
  }

  /**
   * Adicionar membro a um perfil (via RLS)
   */
  static async addMember(
    profileId: string,
    userId: string,
    role: ProfileRole = 'member'
  ): Promise<ServiceResponse<ProfileMember>> {
    const roleError = this.editableRoleError(role);
    if (roleError) return { success: false, error: roleError };
    try {
      // Ator é obrigatório: deslogado confirmado falha antes do insert e
      // erro de sessão propaga para o catch (success:false). Nunca inserir
      // membro com `invited_by` nulo fingindo autoria desconhecida.
      const currentUser = await SessionService.getCurrentUser();
      if (!currentUser) {
        return {
          success: false,
          error: 'Entre na sua conta para adicionar um membro.',
        };
      }

      const { data, error } = await supabase
        .from('profile_members')
        .insert({
          profile_id: profileId,
          user_id: userId,
          role,
          invited_by: currentUser.id,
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
  ): Promise<ServiceResponse<{ success: boolean; message?: string }>> {
    const roleError = this.editableRoleError(role);
    if (roleError) return { success: false, error: roleError };
    try {
      const result = await ProfileRpcService.inviteMemberByEmail<{
        success?: boolean;
        error?: string;
        message?: string;
      }>(profileId, email.trim(), role);
      if (!result.success) {
        return {
          success: false,
          error: result.error || 'Não foi possível convidar o membro.',
        };
      }

      return {
        success: true,
        data: {
          success: true,
          message: result.message,
        },
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível convidar o membro.'),
      };
    }
  }

  /**
   * Remover membro de um perfil (via RLS)
   */
  static async removeMember(profileId: string, userId: string): Promise<ServiceResponse<void>> {
    try {
      const ownerError = await this.ownerTargetError(profileId, userId);
      if (ownerError) return { success: false, error: ownerError };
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
    const roleError = this.editableRoleError(newRole);
    if (roleError) return { success: false, error: roleError };
    try {
      const ownerError = await this.ownerTargetError(profileId, userId);
      if (ownerError) return { success: false, error: ownerError };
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
   *
   * Falhas são propagadas: null significa "sem membership ativa" confirmado,
   * nunca uma consulta que falhou — isOwner/isManager não afirmam false
   * sobre uma leitura que não aconteceu.
   */
  static async getActiveRole(
    profileId: string,
    userId?: string,
  ): Promise<ProfileRole | null> {
    const result = await this.getActiveRoleResult(profileId, userId);
    if (!result.success) {
      throw new Error(
        result.error || 'Não foi possível verificar sua função no perfil.',
      );
    }

    return result.data ?? null;
  }

  /**
   * Verificar se usuário é owner ativo de um perfil.
   * Propaga falha de leitura em vez de afirmar false.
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

