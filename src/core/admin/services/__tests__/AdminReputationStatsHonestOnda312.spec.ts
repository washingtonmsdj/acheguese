import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDriversWithStats: vi.fn(),
  getVerifiedProfilesCount: vi.fn(),
  getTotalProfilesCount: vi.fn(),
  getModerationRows: vi.fn(),
}));

vi.mock("@/core/admin", () => ({
  adminCommunityAlertsService: {},
  adminCommunityIssuesService: {},
  adminNotificationsService: {},
}));
vi.mock("@/core/admin/services/AdminClassifiedsService", () => ({
  adminClassifiedsService: {},
}));
vi.mock("@/core/admin/services/AdminDriverModerationService", () => ({
  AdminDriverModerationService: { getModerationRows: mocks.getModerationRows },
}));
vi.mock("@/core/admin/services/AdminDriverPresenceReadService", () => ({
  AdminDriverPresenceReadService: {},
}));
vi.mock("@/core/admin/services/AdminMobilityService", () => ({
  adminMobilityService: { getDriversWithStats: mocks.getDriversWithStats },
}));
vi.mock("@/core/admin/services/AdminStatsService", () => ({
  adminStatsService: {},
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getVerifiedProfilesCount: mocks.getVerifiedProfilesCount,
    getTotalProfilesCount: mocks.getTotalProfilesCount,
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { getReputationStats } from "../admin.queries";

function driver(profile_id: string, rating: number) {
  return { profile_id, rating };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getDriversWithStats.mockResolvedValue([
    driver("d1", 5),
    driver("d2", 4),
    driver("d3", 0),
  ]);
  mocks.getVerifiedProfilesCount.mockResolvedValue(1500);
  mocks.getTotalProfilesCount.mockResolvedValue(2000);
  mocks.getModerationRows.mockResolvedValue(
    new Map([
      ["d1", { is_suspended: false }],
      ["d2", { is_suspended: true }],
      ["d3", { is_suspended: false }],
    ]),
  );
});

describe("getReputationStats (onda 312A)", () => {
  it("media so entre avaliados, verificados exatos acima de 1000, passageiro null", async () => {
    await expect(getReputationStats()).resolves.toEqual({
      totalPassengers: 1997,
      avgPassengerRating: null,
      totalDrivers: 3,
      avgDriverRating: 4.5,
      verifiedProfiles: 1500,
      suspendedDrivers: 1,
    });
  });

  it("erro de fonte propaga, nunca zeros inventados", async () => {
    mocks.getVerifiedProfilesCount.mockRejectedValue(new Error("boom"));
    await expect(getReputationStats()).rejects.toThrow("boom");
  });

  it("moderacao incompleta (mapa vazio em erro) rejeita em vez de 0 suspensos", async () => {
    mocks.getModerationRows.mockResolvedValue(new Map());
    await expect(getReputationStats()).rejects.toThrow(/moderacao incompleta/);
  });

  it("rating impossivel e duplicado rejeitam", async () => {
    mocks.getDriversWithStats.mockResolvedValue([driver("d1", 7)]);
    await expect(getReputationStats()).rejects.toThrow(/fora do intervalo/);
    mocks.getDriversWithStats.mockResolvedValue([driver("d1", 5), driver("d1", 5)]);
    await expect(getReputationStats()).rejects.toThrow(/duplicado/);
  });

  it("contagens inconsistentes rejeitam em vez de clamp para 0", async () => {
    mocks.getTotalProfilesCount.mockResolvedValue(2);
    await expect(getReputationStats()).rejects.toThrow(/verificados acima|menor que/);
  });

  it("sem motoristas avaliados: media null, zeros reais preservados", async () => {
    mocks.getDriversWithStats.mockResolvedValue([]);
    mocks.getModerationRows.mockResolvedValue(new Map());
    mocks.getVerifiedProfilesCount.mockResolvedValue(0);
    mocks.getTotalProfilesCount.mockResolvedValue(0);
    await expect(getReputationStats()).resolves.toEqual({
      totalPassengers: 0,
      avgPassengerRating: null,
      totalDrivers: 0,
      avgDriverRating: null,
      verifiedProfiles: 0,
      suspendedDrivers: 0,
    });
  });
});
