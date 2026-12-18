import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getProfileById: vi.fn(),
    getProfileByType: vi.fn(),
    getActiveProfile: vi.fn(),
  },
}));
vi.mock("@/core/mobility/services/RideRatingService", () => ({
  RideRatingService: { getSummary: vi.fn() },
}));
vi.mock("@/core/mobility/services/DriverEarningsReadService", () => ({
  DriverEarningsReadService: { list: vi.fn() },
}));

import { profileService } from "@/core/profiles/services/ProfileService";
import { RideRatingService } from "@/core/mobility/services/RideRatingService";
import { getPassengerRating } from "@/core/mobility/services/MobilityServiceDriverQueries";

const mockedProfile = vi.mocked(profileService);
const mockedSummary = vi.mocked(RideRatingService.getSummary);

describe("getPassengerRating erro != vazio (onda 294B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedProfile.getProfileById.mockResolvedValue({ id: "profile-1" } as never);
    mockedProfile.getProfileByType.mockResolvedValue(null);
    mockedProfile.getActiveProfile.mockResolvedValue(null);
  });

  it("falha ao ler o resumo propaga, nunca vira rating 0", async () => {
    mockedSummary.mockRejectedValue(new Error("rls denied"));
    await expect(getPassengerRating("user-1")).rejects.toThrow("rls denied");
  });

  it("falha ao resolver o perfil propaga, nunca vira 'sem avaliacoes'", async () => {
    mockedProfile.getProfileById.mockRejectedValue(new Error("network down"));
    await expect(getPassengerRating("user-1")).rejects.toThrow("network down");
    expect(mockedSummary).not.toHaveBeenCalled();
  });

  it("ausencia comprovada de avaliacoes continua 0", async () => {
    mockedSummary.mockResolvedValue({
      profileId: "profile-1",
      averageRating: 0,
      totalRatings: 0,
    } as never);
    await expect(getPassengerRating("user-1")).resolves.toBe(0);
  });

  it("rating real continua retornando a media", async () => {
    mockedSummary.mockResolvedValue({
      profileId: "profile-1",
      averageRating: 4.66,
      totalRatings: 3,
    } as never);
    await expect(getPassengerRating("user-1")).resolves.toBe(4.7);
  });
});
