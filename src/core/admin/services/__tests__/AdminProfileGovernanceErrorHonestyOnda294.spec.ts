import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 294A: governanca de identidade (Admin Identidade) — erro de
// leitura nao pode virar zeros/lista vazia/detalhe "inexistente".
// A pagina ja trata isError nas tres queries; o servico e os loaders
// engoliam o erro e tornavam esse estado morto.

const mocks = vi.hoisted(() => ({
  getAllProfileIds: vi.fn(),
  getAccessibleProfilesByIds: vi.fn(),
  getProfilesFiltered: vi.fn(),
  getAccessibleProfileById: vi.fn(),
  getUserRoles: vi.fn(),
  getProfilesByUserId: vi.fn(),
  getProfileContext: vi.fn(),
  getUsernameHistory: vi.fn(),
  from: vi.fn(),
  invoke: vi.fn(),
  getDriverData: vi.fn(),
  getProfileMembersResult: vi.fn(),
  getProfileMemberCounts: vi.fn(),
  getProfessionalByProfileId: vi.fn(),
  getProfessionalByProfileIds: vi.fn(),
  getSettingsUserIds: vi.fn(),
  getUserSettings: vi.fn(),
  getReviewAggregatesAdmin: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: mocks.from,
    functions: { invoke: mocks.invoke },
  },
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAllProfileIds: mocks.getAllProfileIds,
    getAccessibleProfilesByIds: mocks.getAccessibleProfilesByIds,
    getProfilesFiltered: mocks.getProfilesFiltered,
    getAccessibleProfileById: mocks.getAccessibleProfileById,
    getUserRoles: mocks.getUserRoles,
    getProfilesByUserId: mocks.getProfilesByUserId,
    getProfileContext: mocks.getProfileContext,
  },
  ProfileService: { getUsernameHistory: mocks.getUsernameHistory },
}));

vi.mock("@/core/profiles/services/multi-profile/driverService", () => ({
  DriverService: { getDriverData: mocks.getDriverData },
}));

vi.mock("@/core/profiles/services/multi-profile/profileMembersService", () => ({
  ProfileMembersService: {
    getProfileMembersResult: mocks.getProfileMembersResult,
    getProfileMemberCounts: mocks.getProfileMemberCounts,
  },
}));

vi.mock("@/core/professional/services/professional.linked-entity", () => ({
  getProfessionalLinkedEntityByProfileId: mocks.getProfessionalByProfileId,
  getProfessionalLinkedEntitiesByProfileIds: mocks.getProfessionalByProfileIds,
}));

vi.mock("../AdminNotificationsService", () => ({
  adminNotificationsService: {
    getSettingsUserIds: mocks.getSettingsUserIds,
    getUserSettings: mocks.getUserSettings,
  },
}));

vi.mock("@/core/family", () => ({
  FamilyService: { getCoverageSummaryByUserId: vi.fn() },
  FAMILY_TABLES: { connections: "family_connections" },
}));

vi.mock("@/core/reviews", () => ({
  ReviewsService: { getReviewAggregatesAdmin: mocks.getReviewAggregatesAdmin },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminProfileGovernanceService } from "../AdminProfileGovernanceService";
import {
  loadActiveSubscriptionsByUserId,
  loadEntityMaps,
  loadRolesByUserId,
  loadUserProfileCountMap,
} from "../AdminProfileGovernanceLoaders";

function chain(result: { data: unknown; error: unknown }) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "in", "eq", "order", "limit", "maybeSingle"]) {
    query[method] = vi.fn(() => query);
  }
  query.maybeSingle = vi.fn(async () => result);
  query.then = (resolve: (value: unknown) => void) => resolve(result);
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockImplementation(() => chain({ data: [], error: null }));
  mocks.getSettingsUserIds.mockResolvedValue(new Set());
  mocks.getProfileMemberCounts.mockResolvedValue({
    success: true,
    data: new Map(),
    error: null,
  });
  mocks.getProfessionalByProfileIds.mockResolvedValue({ data: [], error: null });
  mocks.getDriverData.mockResolvedValue(null);
  mocks.getReviewAggregatesAdmin.mockResolvedValue([]);
});

describe("AdminProfileGovernanceService erro != vazio (onda 294A)", () => {
  it("getStats propaga erro em vez de devolver zeros", async () => {
    mocks.getAllProfileIds.mockRejectedValue(new Error("rls negou"));
    await expect(adminProfileGovernanceService.getStats()).rejects.toThrow("rls negou");
  });

  it("getStats propaga erro de loader (assinaturas) em vez de subcontar", async () => {
    mocks.getAllProfileIds.mockResolvedValue(["p1"]);
    mocks.getAccessibleProfilesByIds.mockResolvedValue([
      { id: "p1", user_id: "u1", username: "ana", is_public: true },
    ]);
    mocks.getUserRoles.mockResolvedValue([]);
    mocks.getProfilesByUserId.mockResolvedValue([]);
    mocks.from.mockImplementation((table: string) =>
      table === "profile_username_history"
        ? chain({ data: null, error: new Error("history caiu") })
        : chain({ data: [], error: null }),
    );
    await expect(adminProfileGovernanceService.getStats()).rejects.toThrow("history caiu");
  });

  it("getProfiles propaga erro em vez de lista vazia", async () => {
    mocks.getProfilesFiltered.mockRejectedValue(new Error("timeout"));
    await expect(adminProfileGovernanceService.getProfiles()).rejects.toThrow("timeout");
  });

  it("getProfileDetail propaga erro em vez de null (inexistente)", async () => {
    mocks.getAccessibleProfileById.mockRejectedValue(new Error("rede caiu"));
    await expect(
      adminProfileGovernanceService.getProfileDetail("p1"),
    ).rejects.toThrow("rede caiu");
  });

  it("getProfileDetail mantem null honesto para perfil ausente", async () => {
    mocks.getAccessibleProfileById.mockResolvedValue(null);
    await expect(adminProfileGovernanceService.getProfileDetail("p-x")).resolves.toBeNull();
  });

  it("getProfileDetail propaga erro de fonte interna (assinatura)", async () => {
    mocks.getAccessibleProfileById.mockResolvedValue({
      id: "p1",
      user_id: "u1",
      name: "Ana",
      username: "ana",
      profile_type: "personal",
      is_public: true,
    });
    mocks.getUserRoles.mockResolvedValue([]);
    mocks.getProfilesByUserId.mockResolvedValue([]);
    mocks.getProfileMembersResult.mockResolvedValue({ success: true, data: [], error: null });
    mocks.getProfessionalByProfileId.mockResolvedValue({ data: null, error: null });
    mocks.getUserSettings.mockResolvedValue(null);
    mocks.getUsernameHistory.mockResolvedValue([]);
    mocks.invoke.mockResolvedValue({ data: { summary: null }, error: null });
    mocks.getProfileContext.mockResolvedValue(null);
    mocks.from.mockImplementation((table: string) =>
      table === "user_subscriptions"
        ? chain({ data: null, error: new Error("subs caiu") })
        : chain({ data: [], error: null }),
    );
    await expect(adminProfileGovernanceService.getProfileDetail("p1")).rejects.toThrow(
      "subs caiu",
    );
  });
});

describe("AdminProfileGovernanceLoaders erro != mapa vazio (onda 294A)", () => {
  it("loadRolesByUserId propaga falha de um usuario", async () => {
    mocks.getUserRoles.mockRejectedValue(new Error("roles caiu"));
    await expect(loadRolesByUserId(["u1"])).rejects.toThrow("roles caiu");
  });

  it("loadUserProfileCountMap nao fabrica contagem 0 em erro", async () => {
    mocks.getProfilesByUserId.mockRejectedValue(new Error("profiles caiu"));
    await expect(loadUserProfileCountMap(["u1"])).rejects.toThrow("profiles caiu");
  });

  it("loadActiveSubscriptionsByUserId propaga erro da consulta", async () => {
    mocks.from.mockImplementation(() =>
      chain({ data: null, error: new Error("subs caiu") }),
    );
    await expect(loadActiveSubscriptionsByUserId(["u1"])).rejects.toThrow("subs caiu");
  });

  it("loadEntityMaps propaga erro de business_data", async () => {
    mocks.from.mockImplementation(() =>
      chain({ data: null, error: new Error("business caiu") }),
    );
    await expect(loadEntityMaps(["p1"])).rejects.toThrow("business caiu");
  });

  it("loaders com entrada vazia seguem vazios sem consultar", async () => {
    await expect(loadRolesByUserId([])).resolves.toEqual(new Map());
    await expect(loadActiveSubscriptionsByUserId([])).resolves.toEqual(new Map());
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
