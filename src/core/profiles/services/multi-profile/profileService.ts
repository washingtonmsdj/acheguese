/**
 * PROFILE SERVICE - FASE 3
 * Service layer SSOT para operações de perfil
 * Fonte: ARQUITETURA_MULTI_PERFIL_DEFINITIVA.md v3.0
 * 
 * REGRAS:
 * - Zero acesso direto ao Supabase fora deste service
 * - Todas as operações passam por RPCs ou views públicas
 * - Authenticated usa RLS via queries diretas
 * - Anon usa apenas views públicas
 */
import { logger } from '@/shared/utils/logger';
import { selectLooseRows } from '@/integrations/supabase';
import { SessionService } from '@/core/session/services/SessionService';
import { SessionState } from '@/core/session/state/SessionState';
import { ProfileRpcService } from '../ProfileRpcService';
import {
  isEffectivelyPublicProfile,
  resolvePublicLocationVisibility,
} from '../../utils/profileVisibility';
import {
  getBusinessProfileExtension,
  updateBusinessProfileExtension,
} from "@/core/business/services/business.profile-extension";
import { ProfessionalService } from './professionalService';
import { DriverService } from './driverService';
import { ProfileMembersService } from './profileMembersService';
import { MultiProfileRuntimeService } from './runtimeProfileService';
import type {
  Profile,
  UpdateProfileInput,
  ServiceResponse,
  ProfileWithExtension,
  LoadProfileEditorInput,
  ProfileEditorSnapshot,
  SaveProfileEditorInput,
  ProfileEditorExtensionForms,
  BusinessData,
  ProfessionalData,
  DriverData,
} from './types';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

type PublicProfileRecord = Record<string, unknown>;


export class MultiProfileService {
  private static getEditablePersonalHandle(
    profile?: Pick<Profile, 'profile_type' | 'handle'> | null,
  ): string | null {
    if (!profile || profile.profile_type !== 'personal') {
      return null;
    }

    return profile.handle ?? '';
  }

  private static buildBaseForm(profile: Profile): UpdateProfileInput {
    return {
      display_name: profile.display_name,
      bio: profile.bio ?? '',
      short_bio: profile.short_bio ?? '',
      contact_email: profile.contact_email ?? '',
      phone: profile.phone ?? '',
      website: profile.website ?? '',
      location: profile.location ?? '',
      location_id: profile.location_id ?? undefined,
      main_territory_location_id: profile.main_territory_location_id ?? undefined,
      street: profile.street ?? '',
      state: profile.state ?? '',
      // Fail-closed: sem escolha explícita a localização fica oculta;
      // salvar outro campo nunca publica cidade por padrão. show_* não
      // têm leitor público e não são mais escritos pelo cliente.
      public_location_visibility: resolvePublicLocationVisibility(
        profile.public_location_visibility,
      ),
      is_public: isEffectivelyPublicProfile(profile.is_public),
    };
  }

  private static async loadExtensionForms(
    profile: Pick<Profile, 'id' | 'profile_type'>,
  ): Promise<ProfileEditorExtensionForms> {
    if (profile.profile_type === 'business') {
      const bizForm = await getBusinessProfileExtension(profile.id);
      return {
        bizForm: bizForm || {},
        proForm: {},
        drvForm: {},
      };
    }

    if (profile.profile_type === 'professional') {
      const proForm = await ProfessionalService.getProfessionalData(profile.id);
      return {
        bizForm: {},
        proForm: proForm || {},
        drvForm: {},
      };
    }

    if (profile.profile_type === 'driver') {
      const drvForm = await DriverService.getDriverData(profile.id);
      return {
        bizForm: {},
        proForm: {},
        drvForm: drvForm || {},
      };
    }

    return {
      bizForm: {},
      proForm: {},
      drvForm: {},
    };
  }

  private static async saveExtensionForms(
    profile: Pick<Profile, 'id' | 'profile_type'>,
    forms: ProfileEditorExtensionForms,
  ): Promise<ServiceResponse<void>> {
    try {
      if (profile.profile_type === 'business') {
        const {
          profile_id: _unusedProfileId,
          created_at: _unusedCreatedAt,
          updated_at: _unusedUpdatedAt,
          tax_id: _unusedTaxId,
          ...bizUpdates
        } = forms.bizForm as BusinessData & {
          created_at?: string;
          updated_at?: string;
        };

        await updateBusinessProfileExtension(profile.id, bizUpdates);
      }

      if (profile.profile_type === 'professional') {
        const {
          profile_id: _unusedProfileId,
          created_at: _unusedCreatedAt,
          updated_at: _unusedUpdatedAt,
          ...proUpdates
        } = forms.proForm as ProfessionalData & {
          created_at?: string;
          updated_at?: string;
        };

        const result = await ProfessionalService.updateProfessionalData(profile.id, proUpdates);
        if (!result.success) {
          return { success: false, error: result.error };
        }
      }

      if (profile.profile_type === 'driver') {
        const {
          profile_id: _unusedProfileId,
          created_at: _unusedCreatedAt,
          updated_at: _unusedUpdatedAt,
          ...drvUpdates
        } = forms.drvForm as DriverData & {
          created_at?: string;
          updated_at?: string;
        };

        const result = await DriverService.updateDriverData(profile.id, drvUpdates);
        if (!result.success) {
          return { success: false, error: result.error };
        }
      }

      return { success: true };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível salvar o perfil.'),
      };
    }
  }

  /**
   * Listar perfis do usuário autenticado (via RLS)
   */
  static async getMyProfiles(userId?: string): Promise<Profile[]> {
    // `[]` só para deslogado confirmado; falha de sessão/leitura propaga
    // (erro ≠ vazio), senão a Conta exibe "sem perfis" em indisponibilidade.
    const cachedUser = SessionState.getState().user;
    const resolvedUserId =
      userId ??
      cachedUser?.id ??
      (await SessionService.getCurrentUser())?.id;
    if (!resolvedUserId) return [];

    return MultiProfileRuntimeService.getMyProfiles(resolvedUserId);
  }

  /**
   * Buscar perfil por ID (via RLS)
   */
  static async getProfileById(profileId: string): Promise<Profile | null> {
    // Falha de leitura propaga: `null` só para ausência/sem acesso.
    // Engolir o erro fazia o editor hidratar do snapshot resumido da
    // sessão e o salvar apagar bio/contato/localização com sucesso.
    const profiles = await ProfileRpcService.getAccessibleProfiles<Profile[]>({
      profileIds: [profileId],
    });
    return profiles[0] ?? null;
  }

  /**
   * Buscar perfil público por handle (via view pública)
   */
  static async getPublicProfileByHandle(handle: string): Promise<PublicProfileRecord | null> {
    try {
      const { data, error } = await selectLooseRows<PublicProfileRecord>('public_profiles', {
        filters: [{ op: 'eq', column: 'handle', value: handle }],
        limit: 1,
      });

      if (error) throw error;

      return data?.[0] ?? null;
    } catch (error: unknown) {
      logger.error('Error fetching public profile:', error);
      return null;
    }
  }

  /**
   * Buscar perfil público business por handle
   */
  static async getPublicBusinessProfile(handle: string): Promise<PublicProfileRecord | null> {
    try {
      const { data, error } = await selectLooseRows<PublicProfileRecord>('public_business_profiles', {
        filters: [{ op: 'eq', column: 'handle', value: handle }],
        limit: 1,
      });

      if (error) throw error;

      return data?.[0] ?? null;
    } catch (error: unknown) {
      logger.error('Error fetching public business profile:', error);
      return null;
    }
  }

  /**
   * Buscar perfil público professional por handle
   */
  static async getPublicProfessionalProfile(handle: string): Promise<PublicProfileRecord | null> {
    try {
      const { data, error } = await selectLooseRows<PublicProfileRecord>('public_professional_profiles', {
        filters: [{ op: 'eq', column: 'handle', value: handle }],
        limit: 1,
      });

      if (error) throw error;

      return data?.[0] ?? null;
    } catch (error: unknown) {
      logger.error('Error fetching public professional profile:', error);
      return null;
    }
  }

  /**
   * Buscar perfil público driver por handle
   */
  static async getPublicDriverProfile(handle: string): Promise<PublicProfileRecord | null> {
    try {
      const { data, error } = await selectLooseRows<PublicProfileRecord>('public_driver_profiles', {
        filters: [{ op: 'eq', column: 'handle', value: handle }],
        limit: 1,
      });

      if (error) throw error;

      return data?.[0] ?? null;
    } catch (error: unknown) {
      logger.error('Error fetching public driver profile:', error);
      return null;
    }
  }

  /**
   * Atualizar dados base editáveis do perfil pelo broker canônico.
   * Alteração de handle continua no comando de identidade dedicado.
   */
  static async updateProfile(profileId: string, updates: UpdateProfileInput): Promise<ServiceResponse<Profile>> {
    try {
      const { handle, ...patch } = updates;
      if (handle !== undefined) {
        throw new Error('Use updateHandle para alterar o identificador público');
      }

      const result = await ProfileRpcService.updateOwnedProfile<
        ServiceResponse<{ profile_id: string; username?: string | null }>
      >(profileId, patch as Record<string, unknown>);

      if (!result.success) {
        throw new Error(result.error || 'Profile broker rejected update');
      }

      // O broker já aplicou: recarga falha/ausente é sucesso parcial
      // declarado, não falha genérica que convida a salvar de novo.
      let refreshed: Profile | null;
      try {
        refreshed = await this.getProfileById(profileId);
      } catch {
        refreshed = null;
      }
      if (!refreshed) {
        return {
          success: false,
          error:
            'Perfil salvo, mas não foi possível recarregar os dados. Recarregue a página antes de editar novamente.',
        };
      }

      return {
        success: true,
        data: refreshed,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível atualizar o perfil.'),
      };
    }
  }

  /**
   * Atualizar handle (via RPC)
   */
  static async updateHandle(profileId: string, newHandle: string): Promise<ServiceResponse<{ handle: string }>> {
    try {
      return ProfileRpcService.updateHandle<ServiceResponse<{ handle: string }>>(
        profileId,
        newHandle,
      );
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível atualizar o nome de usuário.'),
      };
    }
  }

  /**
   * Verifica se o usuario pode editar o perfil.
   * Permite:
   * - ownership estrutural (`profiles.user_id = auth.uid`)
   * - owner/admin operacional em `profile_members`
   */
  static async canEditProfile(
    profileId: string,
    userId: string,
    availableProfiles: ReadonlyArray<Profile> = [],
  ): Promise<boolean> {
    const ownedProfile = availableProfiles.find((profile) => profile.id === profileId);
    if (ownedProfile?.user_id === userId) {
      return true;
    }

    return ProfileMembersService.isManager(profileId, userId);
  }

  /**
   * Carrega o snapshot canonico de edicao de perfil.
   */
  static async loadProfileEditor(
    input: LoadProfileEditorInput,
  ): Promise<ServiceResponse<ProfileEditorSnapshot>> {
    try {
      const { profileId, userId, availableProfiles = [] } = input;
      const isAllowed = await this.canEditProfile(profileId, userId, availableProfiles);

      if (!isAllowed) {
        return {
          success: false,
          error: 'ACCESS_DENIED',
        };
      }

      // Sempre hidrata o editor com o registro canônico completo da tabela profiles.
      // O snapshot de `availableProfiles` pode ser resumido e omitir campos opcionais
      // (ex.: bio, contato, localização): usá-lo como fallback transformava
      // esses campos em "" no formulário e o salvar os apagava no servidor.
      // `availableProfiles` serve só à checagem de ownership acima; erro de
      // leitura propaga (estado de erro do editor) e ausência é NOT_FOUND.
      const profile = await this.getProfileById(profileId);

      if (!profile) {
        return {
          success: false,
          error: 'PROFILE_NOT_FOUND',
        };
      }

      const extensionForms = await this.loadExtensionForms(profile);
      const editableUsername = this.getEditablePersonalHandle(profile);

      return {
        success: true,
        data: {
          profile,
          baseForm: this.buildBaseForm(profile),
          editableUsername,
          username: editableUsername ?? '',
          originalUsername: editableUsername ?? '',
          ...extensionForms,
        },
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível carregar o editor de perfil.'),
      };
    }
  }

  /**
   * Persiste o agregado de edicao do perfil.
   *
   * Ordem:
   * 1. campos base do profile
   * 2. extensao por tipo
   * 3. handle/username publico, quando aplicavel
   *
   * O handle e aplicado por ultimo para evitar mutacao de identidade publica
   * quando o restante do payload falha antes.
   */
  static async saveProfileEditor(
    input: SaveProfileEditorInput,
  ): Promise<ServiceResponse<Profile>> {
    try {
      const normalizedUsername = input.username?.trim();
      const originalUsername = input.originalUsername?.trim();

      // Apagar o username não é uma operação suportada: sem esta rejeição o
      // save retornava sucesso mantendo o handle antigo (sucesso falso).
      // Rejeitar antes de persistir base/extensão evita salvamento parcial.
      if (
        input.profile.profile_type === 'personal' &&
        originalUsername &&
        !normalizedUsername
      ) {
        return {
          success: false,
          error:
            'O nome de usuário não pode ficar vazio. Informe um nome de usuário para salvar.',
        };
      }

      const baseResult = await this.updateProfile(input.profile.id, input.baseForm);
      if (!baseResult.success || !baseResult.data) {
        return {
          success: false,
          error: getFriendlyErrorMessage(baseResult.error, 'Não foi possível atualizar o perfil.'),
        };
      }

      const extensionResult = await this.saveExtensionForms(input.profile, {
        bizForm: input.bizForm,
        proForm: input.proForm,
        drvForm: input.drvForm,
      });

      if (!extensionResult.success) {
        return {
          success: false,
          error: extensionResult.error,
        };
      }

      const shouldUpdateHandle =
        input.profile.profile_type === 'personal' &&
        normalizedUsername &&
        normalizedUsername !== originalUsername;

      if (shouldUpdateHandle) {
        const handleResult = await this.updateHandle(input.profile.id, normalizedUsername);
        if (!handleResult.success) {
          return {
            success: false,
            // Base/extensão já persistiram: declarar o sucesso parcial em
            // vez de sugerir que nada foi salvo.
            error: handleResult.error
              ? `Perfil salvo, mas o nome de usuário não foi atualizado: ${handleResult.error}`
              : 'Perfil salvo, mas não foi possível atualizar o nome de usuário.',
          };
        }
      }

      return {
        success: true,
        data: {
          ...baseResult.data,
          handle:
            shouldUpdateHandle && normalizedUsername
              ? normalizedUsername
              : baseResult.data.handle,
        },
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível salvar o perfil.'),
      };
    }
  }

  /**
   * Deletar perfil (via RPC)
   */
  static async deleteProfile(profileId: string): Promise<ServiceResponse<{ profile_id: string }>> {
    try {
      return ProfileRpcService.deleteProfile<ServiceResponse<{ profile_id: string }>>(profileId);
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível excluir o perfil.'),
      };
    }
  }

  /**
   * Transferir ownership (via RPC)
   */
  static async transferOwnership(profileId: string, newOwnerUserId: string): Promise<ServiceResponse<{ profile_id: string }>> {
    try {
      return ProfileRpcService.transferOwnership<ServiceResponse<{ profile_id: string }>>(
        profileId,
        newOwnerUserId,
      );
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível transferir a propriedade.'),
      };
    }
  }
}

