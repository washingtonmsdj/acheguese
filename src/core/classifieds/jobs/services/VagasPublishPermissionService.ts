import { RoleService } from "@/core/authorization/services/RoleService";
import { profileService } from "@/core/profiles/services/ProfileService";
import { ProfileMembersService } from "@/core/profiles/services/multi-profile/profileMembersService";
import {
  getBusinessJobPostingStateByProfileId,
  type BusinessJobPostingState,
} from "@/core/business/services/businessIdentity.read";
import { logger } from "@/shared/utils/logger";

export type VagaPublishDeniedReason =
  | "NOT_AUTHENTICATED"
  | "NO_ACTIVE_PROFILE"
  | "NO_ACTIVE_LOCATION"
  | "PROFILE_NOT_BUSINESS"
  | "INSUFFICIENT_PROFILE_ROLE"
  | "BUSINESS_NOT_FOUND"
  | "BUSINESS_INACTIVE"
  | "BUSINESS_POSTING_DISABLED"
  | "UNKNOWN";

export interface VagaPublishPermission {
  canPublish: boolean;
  isAdmin: boolean;
  /**
   * true somente quando a negação é falha de leitura (UNKNOWN): nada foi
   * decidido sobre a permissão, então a UI deve oferecer retry em vez de
   * afirmar "bloqueada". Negativas definitivas têm retryable=false.
   */
  retryable: boolean;
  reason?: VagaPublishDeniedReason;
  message: string;
  activeProfileId?: string;
  businessId?: string;
  businessName?: string;
}

interface EvaluatePublishPermissionInput {
  userId: string | null | undefined;
  activeProfileId: string | null | undefined;
  activeLocationId?: string | null;
}

const DENIED_MESSAGES: Record<VagaPublishDeniedReason, string> = {
  NOT_AUTHENTICATED: "Faça login para publicar vagas.",
  NO_ACTIVE_PROFILE: "Selecione um perfil ativo para publicar vagas.",
  NO_ACTIVE_LOCATION: "Selecione um território ativo para publicar vagas.",
  PROFILE_NOT_BUSINESS:
    "Somente perfis do tipo empresa podem publicar vagas.",
  INSUFFICIENT_PROFILE_ROLE:
    "Você precisa ser owner/admin do perfil para publicar vagas.",
  BUSINESS_NOT_FOUND:
    "Complete o cadastro da empresa antes de publicar vagas.",
  BUSINESS_INACTIVE:
    "A empresa precisa estar ativa para publicar vagas.",
  BUSINESS_POSTING_DISABLED:
    "A publicação de vagas foi desativada para esta empresa. Contate o administrador.",
  UNKNOWN:
    "Não foi possível validar as permissões para publicar vagas. Tente novamente.",
};

function getDeniedMessageByReason(reason: VagaPublishDeniedReason): string {
  return DENIED_MESSAGES[reason] ?? DENIED_MESSAGES.UNKNOWN;
}

export class VagasPublishPermissionService {
  static async evaluate(
    input: EvaluatePublishPermissionInput,
  ): Promise<VagaPublishPermission> {
    const userId = input.userId ?? null;
    const activeProfileId = input.activeProfileId ?? null;
    const activeLocationId = input.activeLocationId ?? null;

    if (!userId) {
      return this.denied("NOT_AUTHENTICATED", false);
    }

    if (!activeProfileId) {
      return this.denied("NO_ACTIVE_PROFILE", false);
    }

    let isAdmin = false;
    let adminCheckFailed = false;
    try {
      isAdmin = await RoleService.isAdmin(userId);
    } catch (error) {
      // Falha de leitura não é "não é admin": se o caminho da empresa não
      // liberar por si, a negativa vira UNKNOWN (retry) em vez de definitiva,
      // pois admin contornaria as negativas abaixo.
      adminCheckFailed = true;
      logger.warn("[VagasPublishPermissionService] Falha ao verificar admin", {
        userId,
        error,
      });
    }

    if (!activeLocationId) {
      return this.denied("NO_ACTIVE_LOCATION", isAdmin);
    }

    try {
      const profileData = await profileService.getAccessibleProfileById(activeProfileId);

      if (!profileData) {
        logger.error("[VagasPublishPermissionService] Erro ao carregar profile", {
          activeProfileId,
        });
        return this.denied("UNKNOWN", isAdmin);
      }

      const profileType = profileData.profile_type ?? null;

      if (!isAdmin && profileType !== "business") {
        return this.deniedOrUnknown("PROFILE_NOT_BUSINESS", isAdmin, adminCheckFailed);
      }

      const isStructuralOwner = profileData.user_id === userId;
      let isManager = isStructuralOwner;

      if (!isManager) {
        const memberRoleResult = await ProfileMembersService.getActiveRoleResult(
          activeProfileId,
          userId,
        );

        if (!memberRoleResult.success) {
          logger.error(
            "[VagasPublishPermissionService] Erro ao validar role de membro",
            memberRoleResult.error,
          );
          return this.denied("UNKNOWN", isAdmin);
        }

        isManager =
          memberRoleResult.data === "owner" || memberRoleResult.data === "admin";
      }

      if (!isAdmin && !isManager) {
        return this.deniedOrUnknown("INSUFFICIENT_PROFILE_ROLE", isAdmin, adminCheckFailed);
      }

      // Leitura tipada na fonte unica (core/business, onda 18): a regra
      // can_post_vagas/status e do dominio Empresas; vagas so pergunta.
      let businessDataTyped: BusinessJobPostingState | null;
      try {
        businessDataTyped =
          await getBusinessJobPostingStateByProfileId(activeProfileId);
      } catch (businessError) {
        logger.error(
          "[VagasPublishPermissionService] Erro ao carregar business_data",
          businessError,
        );
        return this.denied("UNKNOWN", isAdmin);
      }

      if (!isAdmin && !businessDataTyped) {
        return this.deniedOrUnknown("BUSINESS_NOT_FOUND", isAdmin, adminCheckFailed);
      }

      if (
        !isAdmin &&
        businessDataTyped?.status &&
        businessDataTyped.status !== "active"
      ) {
        return this.deniedOrUnknown("BUSINESS_INACTIVE", isAdmin, adminCheckFailed);
      }

      if (!isAdmin && businessDataTyped?.canPostVagas === false) {
        return this.deniedOrUnknown("BUSINESS_POSTING_DISABLED", isAdmin, adminCheckFailed);
      }

      return {
        canPublish: true,
        isAdmin,
        retryable: false,
        message: isAdmin
          ? "Permissão liberada (admin)."
          : "Permissão liberada para publicar vagas.",
        activeProfileId,
        businessId: businessDataTyped?.businessDataId ?? undefined,
        businessName: businessDataTyped?.businessName ?? undefined,
      };
    } catch (error) {
      logger.error("[VagasPublishPermissionService] Erro inesperado", error);
      return this.denied("UNKNOWN", isAdmin);
    }
  }

  static getDeniedMessage(reason: VagaPublishDeniedReason): string {
    return getDeniedMessageByReason(reason);
  }

  private static denied(
    reason: VagaPublishDeniedReason,
    isAdmin: boolean,
  ): VagaPublishPermission {
    return {
      canPublish: false,
      isAdmin,
      retryable: reason === "UNKNOWN",
      reason,
      message: getDeniedMessageByReason(reason),
    };
  }

  /**
   * Negativa que admin contornaria: se a leitura de admin falhou, ela não
   * pode ser afirmada — devolve UNKNOWN (fail-closed, com retry).
   */
  private static deniedOrUnknown(
    reason: VagaPublishDeniedReason,
    isAdmin: boolean,
    adminCheckFailed: boolean,
  ): VagaPublishPermission {
    return this.denied(adminCheckFailed ? "UNKNOWN" : reason, isAdmin);
  }
}

export const vagasPublishPermissionService = VagasPublishPermissionService;
