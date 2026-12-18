import { beforeEach, describe, expect, it, vi } from "vitest";

import { ClassifiedLinkEligibilityService } from "@/core/classifieds/services/ClassifiedLinkEligibilityService";
import { TouristPointLinkEligibilityService } from "@/core/guide/tourist-points/services/TouristPointLinkEligibilityService";
import { PostLinkEligibilityService } from "@/core/posts/services/PostLinkEligibilityService";
import { ProfessionalLinkEligibilityService } from "@/core/professional/services/ProfessionalLinkEligibilityService";

const mocks = vi.hoisted(() => ({
  getClassifiedById: vi.fn(),
  getTouristPointByIdStrict: vi.fn(),
  getTouristPointById: vi.fn(),
  getPostById: vi.fn(),
  getProfessionalSnapshot: vi.fn(),
  getProfessionalById: vi.fn(),
  logger: { warn: vi.fn() },
}));

vi.mock("@/core/classifieds/services/classifieds.queries", () => ({
  getClassifiedById: mocks.getClassifiedById,
}));

vi.mock("@/core/guide/tourist-points/services/TouristPointQueryService", () => ({
  TouristPointQueryService: {
    getByIdStrict: mocks.getTouristPointByIdStrict,
    getById: mocks.getTouristPointById,
  },
}));

vi.mock("@/core/posts/services/posts.queries", () => ({
  getPostById: mocks.getPostById,
}));

vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    getProfessionalLinkEligibilitySnapshot: mocks.getProfessionalSnapshot,
    getProfessionalById: mocks.getProfessionalById,
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: mocks.logger,
}));

/**
 * Onda 294B — irmãos do EventLinkEligibilityService (293B): falha de
 * leitura não pode ser afirmada como "não público/inelegível".
 * Erro propaga (fail-closed: consumidor não escreve sem verificação);
 * ausência real (null strict) continua `false` sem erro.
 */
describe("link eligibility siblings: erro != inelegível (onda 294B)", () => {
  const outage = new Error("read outage");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["classified", () => ClassifiedLinkEligibilityService.isCommunityLinkEligible("c-1"), mocks.getClassifiedById],
    ["post", () => PostLinkEligibilityService.isCommunityLinkEligible("p-1"), mocks.getPostById],
    ["professional", () => ProfessionalLinkEligibilityService.isCommunityLinkEligible("pr-1"), mocks.getProfessionalSnapshot],
    ["tourist_point", () => TouristPointLinkEligibilityService.isCommunityLinkEligible("t-1"), mocks.getTouristPointByIdStrict],
  ] as const)("%s: erro de leitura propaga, não vira false", async (_domain, check, read) => {
    read.mockRejectedValue(outage);

    await expect(check()).rejects.toBe(outage);
    expect(mocks.logger.warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["classified", () => ClassifiedLinkEligibilityService.isCommunityLinkEligible("c-1"), mocks.getClassifiedById],
    ["post", () => PostLinkEligibilityService.isCommunityLinkEligible("p-1"), mocks.getPostById],
    ["professional", () => ProfessionalLinkEligibilityService.isCommunityLinkEligible("pr-1"), mocks.getProfessionalSnapshot],
    ["tourist_point", () => TouristPointLinkEligibilityService.isCommunityLinkEligible("t-1"), mocks.getTouristPointByIdStrict],
  ] as const)("%s: ausência real (null strict) é false sem erro", async (_domain, check, read) => {
    read.mockResolvedValue(null);

    await expect(check()).resolves.toBe(false);
    expect(mocks.logger.warn).not.toHaveBeenCalled();
  });

  it("tourist_point usa a leitura strict, nunca a que engole erro", async () => {
    mocks.getTouristPointByIdStrict.mockResolvedValue({ id: "t-1", status: "published" });

    await expect(
      TouristPointLinkEligibilityService.isCommunityLinkEligible("t-1"),
    ).resolves.toBe(true);
    expect(mocks.getTouristPointById).not.toHaveBeenCalled();
  });

  it("professional usa o snapshot strict, nunca getProfessionalById (lança no not-found)", async () => {
    mocks.getProfessionalSnapshot.mockResolvedValue({
      is_accepting_clients: true,
      visibility: "public_listed",
    });

    await expect(
      ProfessionalLinkEligibilityService.isCommunityLinkEligible("pr-1"),
    ).resolves.toBe(true);
    expect(mocks.getProfessionalById).not.toHaveBeenCalled();
  });
});
