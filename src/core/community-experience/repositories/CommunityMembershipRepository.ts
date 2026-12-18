import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import {
  COMMUNITY_MEMBERSHIP_REQUEST_DEFAULTS,
  type CommunityMembershipRecord,
  type CommunityMembershipRequestInput,
} from "@/core/community-experience/types";

const COMMUNITY_MEMBERSHIP_SELECT = [
  "id",
  "community_id",
  "profile_id",
  "user_id",
  "role",
  "status",
  "join_method",
  "verified_by_residence",
  "invited_by_profile_id",
  "approved_by_profile_id",
  "requested_at",
  "approved_at",
  "joined_at",
  "last_seen_at",
  "metadata",
  "created_at",
  "updated_at",
].join(",");

function isDuplicateMembershipError(error: {
  code?: string;
  message?: string;
}): boolean {
  const message = error.message?.toLowerCase() ?? "";
  return error.code === "23505" || message.includes("duplicate key");
}

export class CommunityMembershipRepository {
  static async findByCommunityAndProfile(
    communityId: string,
    profileId: string,
  ): Promise<CommunityMembershipRecord | null> {
    const { data, error } = await supabase
      .from("community_memberships" as never)
      .select(COMMUNITY_MEMBERSHIP_SELECT)
      .eq("community_id", communityId)
      .eq("profile_id", profileId)
      .maybeSingle();

    // Erro != nao-membro (onda 289B, irmao do CommunityExperienceRepository
    // 287B/288B): null aqui afirmava "sem participacao" em falha real e o
    // useCommunityAccess oferecia "Pedir entrada" a quem ja era membro
    // (fail-open). Quem chama (react-query) decide a degradacao.
    if (error) {
      logger.error(
        "CommunityMembershipRepository.findByCommunityAndProfile",
        error,
      );
      throw error;
    }
    if (!data) return null;
    return data as CommunityMembershipRecord;
  }

  static async requestMembership(
    input: CommunityMembershipRequestInput,
  ): Promise<CommunityMembershipRecord | null> {
    const { data, error } = await supabase
      .from("community_memberships" as never)
      .insert({
        community_id: input.communityId,
        profile_id: input.profileId,
        role: COMMUNITY_MEMBERSHIP_REQUEST_DEFAULTS.ROLE,
        status: COMMUNITY_MEMBERSHIP_REQUEST_DEFAULTS.STATE,
        join_method: COMMUNITY_MEMBERSHIP_REQUEST_DEFAULTS.JOIN_METHOD,
        verified_by_residence: false,
      } as never)
      .select(COMMUNITY_MEMBERSHIP_SELECT)
      .maybeSingle();

    if (error) {
      if (isDuplicateMembershipError(error)) {
        return this.findByCommunityAndProfile(
          input.communityId,
          input.profileId,
        );
      }

      logger.error("CommunityMembershipRepository.requestMembership", error);
      throw error;
    }

    // Insert sem linha e sem erro (RLS filtrando o retorno) nao e
    // sucesso nem "sem participacao": e falha, nunca null silencioso.
    if (!data) {
      throw new Error("community_membership_request_not_persisted");
    }
    return data as CommunityMembershipRecord;
  }

  static async deleteOwnMembership(membershipId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("community_memberships" as never)
      .delete()
      .eq("id", membershipId)
      .select("id");

    // Erro != nada-apagado (onda 289B): false fica reservado ao delete
    // que rodou e nao atingiu linha alguma; falha real relanca.
    if (error) {
      logger.error("CommunityMembershipRepository.deleteOwnMembership", error);
      throw error;
    }
    if (!(data as unknown[] | null)?.length) return false;
    return true;
  }
}
