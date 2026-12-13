import { beforeEach, describe, expect, it, vi } from "vitest";

import { CommunityEntityLinkService } from "@/core/community-experience/services/CommunityEntityLinkService";
import type { CommunityEntityLinkRequestInput } from "@/core/community-experience/types";

const mocks = vi.hoisted(() => ({
  checkEligibility: vi.fn(),
  requestCommunityLink: vi.fn(),
  listActiveByCommunity: vi.fn(),
  listActiveByEntity: vi.fn(),
}));

vi.mock(
  "@/core/community-experience/services/CommunityEntityLinkEligibilityService",
  () => ({
    CommunityEntityLinkEligibilityService: {
      check: mocks.checkEligibility,
    },
  }),
);

vi.mock(
  "@/core/community-experience/repositories/CommunityEntityLinkRepository",
  () => ({
    CommunityEntityLinkRepository: {
      listActiveByCommunity: mocks.listActiveByCommunity,
      listActiveByEntity: mocks.listActiveByEntity,
      requestCommunityLink: mocks.requestCommunityLink,
    },
  }),
);

// Onda 24: as fixtures usam UUIDs válidos — community_id/entity_id/
// created_by_profile_id são colunas UUID no banco (20260708224334) e o
// portão de escrita (entityLinkWriteGate) julga a forma antes da
// elegibilidade; os ids fictícios antigos ("community-1" etc.) nunca
// poderiam existir numa escrita real. As asserções seguem as mesmas.
const input: CommunityEntityLinkRequestInput = {
  communityId: "11111111-1111-4111-8111-111111111111",
  entityType: "business",
  entityId: "22222222-2222-4222-8222-222222222222",
  createdByProfileId: "33333333-3333-4333-8333-333333333333",
};

describe("CommunityEntityLinkService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requests a community link after eligibility passes", async () => {
    const record = {
      id: "link-1",
      community_id: input.communityId,
      entity_type: input.entityType,
      entity_id: input.entityId,
    };

    mocks.checkEligibility.mockResolvedValue({
      eligible: true,
      reason: "eligible",
    });
    mocks.requestCommunityLink.mockResolvedValue(record);

    await expect(CommunityEntityLinkService.requestCommunityLink(input)).resolves.toBe(
      record,
    );

    expect(mocks.checkEligibility).toHaveBeenCalledWith(input);
    expect(mocks.requestCommunityLink).toHaveBeenCalledWith(input);
  });

  it("does not write a community link when eligibility fails", async () => {
    mocks.checkEligibility.mockResolvedValue({
      eligible: false,
      reason: "not_public",
    });

    await expect(CommunityEntityLinkService.requestCommunityLink(input)).resolves.toBeNull();

    expect(mocks.checkEligibility).toHaveBeenCalledWith(input);
    expect(mocks.requestCommunityLink).not.toHaveBeenCalled();
  });

  // Onda 24 — portão de escrita (entityLinkWriteGate): a forma é
  // julgada no serviço ANTES da elegibilidade; dado sujo volta null
  // sem disparar a elegibilidade de nenhum domínio nem o repositório.
  it("does not check eligibility when the entity id is malformed", async () => {
    await expect(
      CommunityEntityLinkService.requestCommunityLink({
        ...input,
        entityId: "business-data-1",
      }),
    ).resolves.toBeNull();

    expect(mocks.checkEligibility).not.toHaveBeenCalled();
    expect(mocks.requestCommunityLink).not.toHaveBeenCalled();
  });

  it("does not check eligibility when the entity type is outside the closed set", async () => {
    await expect(
      CommunityEntityLinkService.requestCommunityLink({
        ...input,
        entityType: "group" as CommunityEntityLinkRequestInput["entityType"],
      }),
    ).resolves.toBeNull();

    expect(mocks.checkEligibility).not.toHaveBeenCalled();
    expect(mocks.requestCommunityLink).not.toHaveBeenCalled();
  });

  it("does not check eligibility when metadata is not an object", async () => {
    await expect(
      CommunityEntityLinkService.requestCommunityLink({
        ...input,
        metadata: ["not", "an", "object"] as unknown as Record<string, unknown>,
      }),
    ).resolves.toBeNull();

    expect(mocks.checkEligibility).not.toHaveBeenCalled();
    expect(mocks.requestCommunityLink).not.toHaveBeenCalled();
  });
});
