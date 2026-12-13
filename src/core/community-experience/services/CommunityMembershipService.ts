import { CommunityMembershipRepository } from "@/core/community-experience/repositories/CommunityMembershipRepository";
import {
  assertValidCommunityMembershipId,
  sanitizeCommunityMembershipRequestInput,
} from "@/core/community-experience/membershipWriteGate";
import type {
  CommunityMembershipRecord,
  CommunityMembershipRequestInput,
} from "@/core/community-experience/types";

export class CommunityMembershipService {
  static async findByCommunityAndProfile(
    communityId: string,
    profileId: string,
  ): Promise<CommunityMembershipRecord | null> {
    return CommunityMembershipRepository.findByCommunityAndProfile(communityId, profileId);
  }

  static async requestMembership(
    input: CommunityMembershipRequestInput,
  ): Promise<CommunityMembershipRecord | null> {
    // Onda 24: portão de escrita — os ids são julgados pelo
    // membershipWriteGate antes de qualquer ida ao banco; dado sujo
    // volta null (a postura que o repositório já tinha pra erro de
    // banco) sem chamar o insert.
    let judged: CommunityMembershipRequestInput;
    try {
      judged = sanitizeCommunityMembershipRequestInput(input);
    } catch {
      return null;
    }
    return CommunityMembershipRepository.requestMembership(judged);
  }

  static async deleteOwnMembership(membershipId: string): Promise<boolean> {
    // Onda 24: portão de escrita — id julgado antes do delete; id
    // sujo volta false (a postura do repositório pra erro) sem
    // chamar o banco.
    let judgedId: string;
    try {
      judgedId = assertValidCommunityMembershipId(membershipId);
    } catch {
      return false;
    }
    return CommunityMembershipRepository.deleteOwnMembership(judgedId);
  }
}
