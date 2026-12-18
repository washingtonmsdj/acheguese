import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 300A (admin-painel): o dashboard principal mentia em erro.
// getActivity/getRecentActivity engoliam a falha devolvendo [] (grafico
// zerado / "nenhuma atividade recente" como se fosse leitura real, erro
// +retry das telas morto); getTableStatsWithTrends escondia a falha atras
// de trends {} apos re-consultar tudo; tendencia 0->N inventava 100% e
// premium sem empresas inventava 0%. Erro propaga; sem denominador e
// null (N/A na UI), nunca percentual inventado.

const m = vi.hoisted(() => ({
  premium: vi.fn(),
  businessesTotal: vi.fn(),
  businessesPeriod: vi.fn(),
  businessesCreatedAt: vi.fn(),
  recentBusinesses: vi.fn(),
  professionalsTotal: vi.fn(),
  professionalsPeriod: vi.fn(),
  classifiedsTotal: vi.fn(),
  classifiedsPeriod: vi.fn(),
  classifiedsCreatedAt: vi.fn(),
  recentClassifieds: vi.fn(),
  eventsTotal: vi.fn(),
  eventsPeriod: vi.fn(),
  eventsCreatedAt: vi.fn(),
  recentEvents: vi.fn(),
  postsTotal: vi.fn(),
  postsPeriod: vi.fn(),
  postsCreatedAt: vi.fn(),
  recentPosts: vi.fn(),
  profilesTotal: vi.fn(),
  profilesPeriod: vi.fn(),
  profilesCreatedAt: vi.fn(),
  recentProfiles: vi.fn(),
  commentsTotal: vi.fn(),
  recentComments: vi.fn(),
  mobilityStats: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getPremiumBusinessesCount: m.premium,
    getTotalBusinessesCount: m.businessesTotal,
    getBusinessesCreatedInPeriod: m.businessesPeriod,
    getBusinessesCreatedAtInPeriod: m.businessesCreatedAt,
    getRecentBusinesses: m.recentBusinesses,
  },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    getTotalProfessionalsCount: m.professionalsTotal,
    getProfessionalsCreatedInPeriod: m.professionalsPeriod,
  },
}));
vi.mock("@/core/admin/services/AdminClassifiedsService", () => ({
  adminClassifiedsService: {
    getTotalClassifiedsCount: m.classifiedsTotal,
    getClassifiedsCreatedInPeriod: m.classifiedsPeriod,
    getClassifiedsCreatedAtInPeriod: m.classifiedsCreatedAt,
    getRecentClassifieds: m.recentClassifieds,
  },
}));
vi.mock("@/core/admin/services/AdminEventsRuntimeService", () => ({
  adminEventsRuntimeService: {
    getTotalEventsCount: m.eventsTotal,
    getEventsCreatedInPeriod: m.eventsPeriod,
    getEventsCreatedAtInPeriod: m.eventsCreatedAt,
    getRecentEvents: m.recentEvents,
  },
}));
vi.mock("@/core/posts/services/PostService", () => ({
  postService: {
    getTotalPostsCount: m.postsTotal,
    getPostsCreatedInPeriod: m.postsPeriod,
    getPostsCreatedAtInPeriod: m.postsCreatedAt,
    getRecentPosts: m.recentPosts,
  },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getTotalProfilesCount: m.profilesTotal,
    getProfilesCreatedInPeriod: m.profilesPeriod,
    getProfilesCreatedAtInPeriod: m.profilesCreatedAt,
    getRecentProfiles: m.recentProfiles,
  },
}));
vi.mock("@/core/comments/services/CommentService", () => ({
  CommentService: {
    getTotalCommentsCount: m.commentsTotal,
    getRecentComments: m.recentComments,
  },
}));
vi.mock("@/core/admin/services/AdminMobilityService", () => ({
  adminMobilityService: { getMobilityStats: m.mobilityStats },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminStatsService } from "../AdminStatsService";

function happyPath() {
  m.premium.mockResolvedValue(2);
  m.businessesTotal.mockResolvedValue(10);
  m.professionalsTotal.mockResolvedValue(3);
  m.classifiedsTotal.mockResolvedValue(4);
  m.eventsTotal.mockResolvedValue(5);
  m.postsTotal.mockResolvedValue(6);
  m.profilesTotal.mockResolvedValue(7);
  m.commentsTotal.mockResolvedValue(8);
  m.mobilityStats.mockResolvedValue({ total_drivers: 9, total_rides: 11 });
  // Periodo: 1a chamada = anterior, 2a = atual (por dominio).
  for (const fn of [
    m.businessesPeriod,
    m.professionalsPeriod,
    m.classifiedsPeriod,
    m.eventsPeriod,
    m.postsPeriod,
    m.profilesPeriod,
  ]) {
    fn.mockResolvedValue(0);
  }
  for (const fn of [
    m.postsCreatedAt,
    m.profilesCreatedAt,
    m.businessesCreatedAt,
    m.eventsCreatedAt,
    m.classifiedsCreatedAt,
  ]) {
    fn.mockResolvedValue([]);
  }
  for (const fn of [
    m.recentBusinesses,
    m.recentPosts,
    m.recentEvents,
    m.recentClassifieds,
    m.recentProfiles,
    m.recentComments,
  ]) {
    fn.mockResolvedValue([]);
  }
}

describe("AdminStatsService honesto (onda 300A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    happyPath();
  });

  it("getActivity propaga erro em vez de periodo zerado", async () => {
    m.postsCreatedAt.mockRejectedValue(new Error("posts down"));
    await expect(adminStatsService.getActivity(7)).rejects.toThrow("posts down");
  });

  it("getActivity rejeita data invalida/fora da janela em vez de subcontar", async () => {
    m.profilesCreatedAt.mockResolvedValue(["nao-e-data"]);
    await expect(adminStatsService.getActivity(7)).rejects.toThrow(/invalida ou fora/);
    m.profilesCreatedAt.mockResolvedValue(["2000-01-01T12:00:00.000Z"]);
    await expect(adminStatsService.getActivity(7)).rejects.toThrow(/invalida ou fora/);
  });

  it("getActivity rejeita janela invalida sem consultar fontes", async () => {
    await expect(adminStatsService.getActivity(0)).rejects.toThrow(/janela/);
    await expect(adminStatsService.getActivity(1.5)).rejects.toThrow(/janela/);
    expect(m.postsCreatedAt).not.toHaveBeenCalled();
  });

  it("getRecentActivity propaga erro em vez de 'nenhuma atividade'", async () => {
    m.recentEvents.mockRejectedValue(new Error("events down"));
    await expect(adminStatsService.getRecentActivity(10)).rejects.toThrow("events down");
  });

  it("getRecentActivity rejeita data invalida e limite invalido", async () => {
    m.recentPosts.mockResolvedValue([{ content: "oi", created_at: "lixo" }]);
    await expect(adminStatsService.getRecentActivity(10)).rejects.toThrow(/data valida/);
    await expect(adminStatsService.getRecentActivity(0)).rejects.toThrow(/limite/);
  });

  it("tendencia 0->N e null (N/A), 0->0 e 0% real, com base calcula", async () => {
    m.businessesPeriod.mockResolvedValueOnce(0).mockResolvedValueOnce(5);
    m.postsPeriod.mockResolvedValueOnce(10).mockResolvedValueOnce(15);
    const { trends } = await adminStatsService.getTableStatsWithTrends(7);
    expect(trends.businesses).toEqual({ value: null, direction: "up" });
    expect(trends.posts).toEqual({ value: 50, direction: "up" });
    expect(trends.profiles).toEqual({ value: 0, direction: "neutral" });
  });

  it("falha de tendencia propaga sem re-consultar stats nem trends {}", async () => {
    m.eventsPeriod.mockRejectedValue(new Error("events period down"));
    await expect(adminStatsService.getTableStatsWithTrends(7)).rejects.toThrow(
      "events period down",
    );
    expect(m.businessesTotal).toHaveBeenCalledTimes(1);
  });

  it("contagem malformada de dominio rejeita em vez de virar numero", async () => {
    m.mobilityStats.mockResolvedValue({ total_drivers: null, total_rides: 1 });
    await expect(adminStatsService.getTableStats()).rejects.toThrow(/contagem invalida/);
  });

  it("premium sem empresas e percentual null; acima do total rejeita", async () => {
    m.premium.mockResolvedValue(0);
    await expect(adminStatsService.getPremiumBusinessStats(0)).resolves.toEqual({
      total: 0,
      percentage: null,
    });
    m.premium.mockResolvedValue(3);
    await expect(adminStatsService.getPremiumBusinessStats(2)).rejects.toThrow(
      /acima do total/,
    );
    await expect(adminStatsService.getPremiumBusinessStats(10)).resolves.toEqual({
      total: 3,
      percentage: 30,
    });
  });
});
