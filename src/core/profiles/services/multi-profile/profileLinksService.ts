/**
 * PROFILE LINKS SERVICE - FASE 3
 * Service layer para gestão de vínculos entre perfis
 * Fonte: ARQUITETURA_MULTI_PERFIL_DEFINITIVA.md v3.0
 */
import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import type { ProfileLink, LinkType, ServiceResponse } from './types';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

type PublicProfileLinkRecord = Record<string, unknown>;

export class ProfileLinksService {
  /**
   * Listar links privados de um perfil (via RLS).
   *
   * Falhas são propagadas: [] significa uma leitura válida sem vínculos.
   */
  static async getProfileLinks(profileId: string): Promise<ProfileLink[]> {
    const { data, error } = await supabase
      .from('profile_links')
      .select('*')
      .eq('from_profile_id', profileId)
      .order('display_order', { ascending: true });

    if (error) throw error;

    return (data || []) as ProfileLink[];
  }

  /**
   * Listar links públicos de um perfil (via view pública)
   */
  static async getPublicProfileLinks(profileId: string): Promise<PublicProfileLinkRecord[]> {
    try {
      const { data, error } = await supabase
        .from('public_profile_links')
        .select('*')
        .eq('from_profile_id', profileId)
        .order('display_order', { ascending: true });

      if (error) throw error;

      return data || [];
    } catch (error: unknown) {
      logger.error('Error fetching public profile links:', error);
      return [];
    }
  }

  /**
   * Criar link entre perfis (via RLS)
   */
  static async createLink(
    fromProfileId: string,
    toProfileId: string,
    linkType: LinkType,
    isPublic: boolean = true,
    displayOrder: number = 0
  ): Promise<ServiceResponse<ProfileLink>> {
    try {
      const { data, error } = await supabase
        .from('profile_links')
        .insert({
          from_profile_id: fromProfileId,
          to_profile_id: toProfileId,
          link_type: linkType,
          is_public: isPublic,
          display_order: displayOrder,
        })
        .select()
        .single();

      if (error) throw error;

      return {
        success: true,
        data: data as ProfileLink,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível criar o vínculo.'),
      };
    }
  }

  /**
   * Atualizar link (via RLS)
   */
  static async updateLink(
    linkId: string,
    updates: Partial<Pick<ProfileLink, 'is_public' | 'display_order'>>
  ): Promise<ServiceResponse<ProfileLink>> {
    try {
      const { data, error } = await supabase
        .from('profile_links')
        .update(updates)
        .eq('id', linkId)
        .select()
        .single();

      if (error) throw error;

      return {
        success: true,
        data: data as ProfileLink,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível atualizar o vínculo.'),
      };
    }
  }

  /**
   * Deletar link (via RLS)
   */
  static async deleteLink(linkId: string): Promise<ServiceResponse<void>> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada e
      // apagado — sucesso falso. Confirmar a linha afetada.
      const { data, error } = await supabase
        .from('profile_links')
        .delete()
        .eq('id', linkId)
        .select('id');

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) {
        return { success: false, error: 'Link nao encontrado ou sem permissao para excluir' };
      }

      return { success: true };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível remover o vínculo.'),
      };
    }
  }

  /**
   * Reordenar links (via RLS)
   */
  static async reorderLinks(links: Array<{ id: string; display_order: number }>): Promise<ServiceResponse<void>> {
    try {
      const updates = links.map(link =>
        supabase
          .from('profile_links')
          .update({ display_order: link.display_order })
          .eq('id', link.id)
          // Sem .select(), link filtrado pelo RLS nao muda e ninguem sabe.
          .select('id')
      );

      const results = await Promise.all(updates);
      const failed = results.find((result) => result.error);
      if (failed?.error) throw failed.error;
      const notApplied = results.some(
        (result) => !Array.isArray(result.data) || result.data.length === 0,
      );
      if (notApplied) {
        return { success: false, error: 'Algum link nao foi reordenado (nao encontrado ou sem permissao)' };
      }

      return { success: true };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível reordenar os vínculos.'),
      };
    }
  }
}

