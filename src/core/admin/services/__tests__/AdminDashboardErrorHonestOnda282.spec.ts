import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 282 (admin dashboard, erro != vazio / metrica inventada):
// - AdminStatsService.getActivity/getRecentActivity devolviam [] em
//   erro: grafico vazio e "Nenhuma atividade recente" mentiam.
// - getTableStatsWithTrends engolia erro de tendencia (trends {}) e
//   inventava +100% quando o periodo anterior era 0.
// - admin.queries getOperationalOverview/getRealtimeMetrics/
//   getReputationStats devolviam tudo zerado em erro, tornando
//   inalcancavel o erro+retry que AdminAnalytics, AdminRealtimeDashboard
//   e RealtimeStatsWidget ja tinham.
// - avgPassengerRating era 0 hardcoded sem produtor, exibido como
//   "Rating Medio Passageiros": removido do tipo/servico/componente.
// Agora erro propaga (superficie mostra erro honesto + retry) e
// tendencia sem base e omitida, nunca inventada.

const h = vi.hoisted(() => {
  const fail = { current: null as string | null };
  const periodCounts = { current: {} as Record<string, [number, number]> };
  const guard = (name: string, value: unknown) => async () => {
    if (fail.current === name) throw new Error(`boom:${name}`);
    return value;
  };
  // Period counts: primeira chamada = periodo anterior, segunda = atual.
  const period = (key: string) => {
    let call = 0;
    return async () => {
      if (fail.current === "period") throw new Error("boom:period");
      const [prev, curr] = periodCounts.current[key] ?? [0, 0];
      return call++ === 0 ? prev : curr;
    };
  };
  return { fail, periodCounts, guard, period };
});

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getTotalBusinessesCount: h.guard("total", 10),
    getBusinessesCreatedInPeriod: h.period("businesses"),
    getBusinessesCreatedAtInPeriod: h.guard("activity", []),
    getRecentBusinesses: h.guard("recent", []),
  },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    getTotalProfessionalsCount: h.guard("total", 5),
    getProfessionalsCreatedInPeriod: h.period("professionals"),
  },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getTotalProfilesCount: h.guard("total", 20),
    getProfilesCreatedInPeriod: h.period("profiles"),
    getProfilesCreatedAtInPeriod: h.guard("activity", []),
    getRecentProfiles: h.guard("recent", []),
    getAdminProfilesList: h.guard("reputation", []),
    getVerifiedProfilesCount: h.guard("reputation", 5),
    getProfilesSummary: h.guard("names", []),
  },
}));
vi.mock("@/core/posts/services/PostService", () => ({
  postService: {
    getTotalPostsCount: h.guard("total", 7),
    getPostsCreatedInPeriod: h.period("posts"),
    getPostsCreatedAtInPeriod: h.guard("activity", []),
    getRecentPosts: h.guard("recent", []),
  },
}));
vi.mock("@/core/comments/services/CommentService", () => ({
  CommentService: {
    getTotalCommentsCount: h.guard("total", 3),
    getRecentComments: h.guard("recent", []),
  },
}));
vi.mock("@/core/admin/services/AdminClassifiedsService", () => ({
  adminClassifiedsService: {
    getTotalClassifiedsCount: h.guard("total", 4),
    getClassifiedsCreatedInPeriod: h.period("classifieds"),
    getClassifiedsCreatedAtInPeriod: h.guard("activity", []),
    getRecentClassifieds: h.guard("recent", []),
    getPendingReportsCount: h.guard("overview", 0),
  },
}));
vi.mock("@/core/admin/services/AdminEventsRuntimeService", () => ({
  adminEventsRuntimeService: {
    getTotalEventsCount: h.guard("total", 2),
    getEventsCreatedInPeriod: h.period("events"),
    getEventsCreatedAtInPeriod: h.guard("activity", []),
    getRecentEvents: h.guard("recent", []),
  },
}));
vi.mock("@/core/admin/services/AdminMobilityService", () => ({
  adminMobilityService: {
    getMobilityStats: h.guard("total", { total_drivers: 1, total_rides: 9 }),
    getRealtimeMetricRides: h.guard("realtime", []),
    getRealtimeOpenRides: h.guard("realtime", []),
    getRealtimeDriverMetricRows: h.guard("realtime", []),
    getRealtimeOnlineDriverDirectory: h.guard("realtime", []),
    getDriversWithStats: h.guard("reputation", []),
  },
}));
vi.mock("@/core/admin", () => ({
  adminCommunityAlertsService: { getStats: h.guard("overview", { total: 0, underReview: 0 }) },
  adminCommunityIssuesService: { getStats: h.guard("overview", { total: 0, underReview: 0 }) },
  adminNotificationsService: { getStats: h.guard("overview", { total: 0, unread: 0 }) },
}));
vi.mock("@/core/admin/services/AdminDriverModerationService", () => ({
  AdminDriverModerationService: { getModerationRows: h.guard("reputation", new Map()) },
}));
vi.mock("@/core/admin/services/AdminDriverPresenceReadService", () => ({
  AdminDriverPresenceReadService: {
    listOnline: h.guard("realtime", { profileIds: [], lastSeenByProfileId: new Map() }),
  },
}));
vi.mock("@/core/mobility/core/RideLifecycleStatus", () => ({
  LEGACY_RIDE_STATUS_ALIASES: {},
  QUERYABLE_CLOSED_RIDE_STATUSES: [],
}));
vi.mock("@/core/mobility/core/RideStateMachine", () => ({
  RIDE_STATE: { REQUESTED: "requested", SEARCHING_DRIVER: "searching", DRIVER_ASSIGNED: "assigned", COMPLETED: "completed" },
}));
vi.mock("@/core/mobility/services/fareMoney", () => ({
  parseFareMoney: () => null,
  resolveFareAmount: () => 0,
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminStatsService } from "../AdminStatsService";
import {
  getOperationalOverview,
  getRealtimeMetrics,
  getReputationStats,
} from "../admin.queries";

describe("admin dashboard: erro honesto, nao vazio/zero (onda 282)", () => {
  beforeEach(() => {
    h.fail.current = null;
    h.periodCounts.current = {};
  });

  it("getActivity propaga erro em vez de devolver []", async () => {
    h.fail.current = "activity";
    await expect(adminStatsService.getActivity(7)).rejects.toThrow("boom:activity");
  });

  it("getRecentActivity propaga erro em vez de devolver []", async () => {
    h.fail.current = "recent";
    await expect(adminStatsService.getRecentActivity(10)).rejects.toThrow("boom:recent");
  });

  it("getTableStatsWithTrends propaga erro de periodo em vez de trends {}", async () => {
    h.fail.current = "period";
    await expect(adminStatsService.getTableStatsWithTrends(7)).rejects.toThrow("boom:period");
  });

  it("tendencia sem base (anterior 0, atual > 0) e N/A (value null, onda 300), nao +100% inventado", async () => {
    h.periodCounts.current = {
      businesses: [0, 5],
      professionals: [4, 6],
      classifieds: [0, 0],
      events: [10, 5],
      posts: [2, 2],
      profiles: [0, 1],
    };
    const { stats, trends } = await adminStatsService.getTableStatsWithTrends(7);
    expect(stats.businesses).toBe(10);
    expect(trends.businesses).toEqual({ value: null, direction: "up" });
    expect(trends.profiles).toEqual({ value: null, direction: "up" });
    expect(trends.professionals).toEqual({ value: 50, direction: "up" });
    expect(trends.events).toEqual({ value: 50, direction: "down" });
    expect(trends.classifieds).toEqual({ value: 0, direction: "neutral" });
    expect(trends.posts).toEqual({ value: 0, direction: "neutral" });
  });

  it("getOperationalOverview propaga erro em vez de overview zerado", async () => {
    h.fail.current = "overview";
    await expect(getOperationalOverview(30)).rejects.toThrow("boom:overview");
  });

  it("getRealtimeMetrics propaga erro em vez de metricas zeradas", async () => {
    h.fail.current = "realtime";
    await expect(getRealtimeMetrics()).rejects.toThrow("boom:realtime");
  });

  it("getReputationStats propaga erro e nao inventa avgPassengerRating", async () => {
    h.fail.current = "reputation";
    await expect(getReputationStats()).rejects.toThrow("boom:reputation");

    h.fail.current = null;
    const stats = await getReputationStats();
    // Sem fonte agregada de rating de passageiro: null honesto, nunca 0.
    expect(stats.avgPassengerRating).toBeNull();
    expect(stats.totalPassengers).toBe(20);
  });
});
