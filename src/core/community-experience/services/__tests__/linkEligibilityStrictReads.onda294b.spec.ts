import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
  applyTerritoryFilter: vi.fn(),
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: vi.fn(),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn() },
}));
vi.mock("@/core/contact", () => ({
  EntityContactService: { getVisibleForEntity: vi.fn() },
}));
vi.mock("@/core/reviews", () => ({ ReviewsService: {} }));
vi.mock("@/core/public-identity", () => ({ PublicIdentityService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { isBusinessCommunityLinkEligibleByDataId } from "@/core/business/services/business.queries";
import { TouristPointQueryService } from "@/core/guide/tourist-points/services/TouristPointQueryService";
import { getProfessionalLinkEligibilitySnapshot } from "@/core/professional/services/professional.queries";

/**
 * Onda 294B — leituras strict por trás da elegibilidade de link:
 * erro de leitura propaga; `null`/`false` somente para ausência real
 * (ou id inválido, no business). Nunca erro afirmado como inelegível.
 */
describe("link eligibility strict reads (onda 294B)", () => {
  const outage = { message: "PostgREST unavailable", code: "PGRST000" };

  beforeEach(() => {
    vi.clearAllMocks();
    const query: Record<string, unknown> = { maybeSingle: mocks.maybeSingle };
    for (const key of ["select", "eq", "in", "or", "order", "range", "limit"]) {
      query[key] = vi.fn(() => query);
    }
    mocks.from.mockReturnValue(query);
  });

  it("business: erro de leitura propaga, não vira false", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: outage });

    await expect(
      isBusinessCommunityLinkEligibleByDataId("11111111-1111-4111-8111-111111111111"),
    ).rejects.toBe(outage);
  });

  it("business: ausência real é false; ativa é true; id inválido é false sem ler", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(
      isBusinessCommunityLinkEligibleByDataId("11111111-1111-4111-8111-111111111111"),
    ).resolves.toBe(false);

    mocks.maybeSingle.mockResolvedValue({ data: { id: "11111111-1111-4111-8111-111111111111" }, error: null });
    await expect(
      isBusinessCommunityLinkEligibleByDataId("11111111-1111-4111-8111-111111111111"),
    ).resolves.toBe(true);

    mocks.from.mockClear();
    await expect(isBusinessCommunityLinkEligibleByDataId("  ")).resolves.toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("tourist_point getByIdStrict: erro propaga; ausência é null", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: outage });
    await expect(TouristPointQueryService.getByIdStrict("t-1")).rejects.toBe(outage);

    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(TouristPointQueryService.getByIdStrict("t-1")).resolves.toBeNull();
  });

  it("professional snapshot: erro propaga; ausência é null (não erro)", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: outage });
    await expect(getProfessionalLinkEligibilitySnapshot("pr-1")).rejects.toThrow(
      "PostgREST unavailable",
    );

    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(getProfessionalLinkEligibilitySnapshot("pr-1")).resolves.toBeNull();
  });
});
