import { CommunityEntityLinkRepository } from "@/core/community-experience/repositories/CommunityEntityLinkRepository";
import { CommunityEntityLinkEligibilityService } from "@/core/community-experience/services/CommunityEntityLinkEligibilityService";
import { sanitizeCommunityEntityLinkRequestInput } from "@/core/community-experience/entityLinkWriteGate";
import type {
  CommunityEntityLinkListOptions,
  CommunityEntityLinkRecord,
  CommunityEntityLinkRequestInput,
  CommunityEntityType,
} from "@/core/community-experience/types";

export class CommunityEntityLinkService {
  static async listActiveByCommunity(
    communityId: string,
    options: CommunityEntityLinkListOptions = {},
  ): Promise<CommunityEntityLinkRecord[]> {
    return CommunityEntityLinkRepository.listActiveByCommunity(communityId, options);
  }

  static async listActiveByEntity(
    entityType: CommunityEntityType,
    entityId: string,
  ): Promise<CommunityEntityLinkRecord[]> {
    return CommunityEntityLinkRepository.listActiveByEntity(entityType, entityId);
  }

  static async requestCommunityLink(
    input: CommunityEntityLinkRequestInput,
  ): Promise<CommunityEntityLinkRecord | null> {
    // Onda 24: portão de escrita — a forma é julgada pelo
    // entityLinkWriteGate ANTES da elegibilidade; dado sujo volta
    // null (a postura de inelegível) sem disparar a elegibilidade de
    // nenhum domínio nem o insert.
    let judged: CommunityEntityLinkRequestInput;
    try {
      judged = sanitizeCommunityEntityLinkRequestInput(input);
    } catch {
      return null;
    }

    const eligibility = await CommunityEntityLinkEligibilityService.check(judged);

    if (!eligibility.eligible) {
      return null;
    }

    return CommunityEntityLinkRepository.requestCommunityLink(judged);
  }
}
