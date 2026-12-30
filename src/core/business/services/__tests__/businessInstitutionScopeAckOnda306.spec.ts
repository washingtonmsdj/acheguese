import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ broker: vi.fn(), brokerCommand: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));
vi.mock("@/core/analytics/AnalyticsService", () => ({ AnalyticsService: {} }));
vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {},
}));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: mocks.broker,
  invokeSupabaseBrokerCommand: mocks.brokerCommand,
}));

import {
  getBusinessInstitutionScopeAdminModel,
  grantBusinessInstitutionScope,
  revokeBusinessInstitutionScope,
} from "@/core/business/services/business.admin";

const scope = {
  scope_id: "scope-1",
  authority_profile_id: "auth-1",
  authority_name: "Prefeitura",
  target_profile_id: "school-1",
  target_name: "Escola",
  authority_kind: "municipal_secretariat",
  school_network: "municipal",
  inep_code: "123",
  evidence_url: "https://example.gov.br/ato",
  grant_reason: "ato oficial publicado",
  granted_at: "2026-01-01T00:00:00Z",
  revoked_at: null,
  revocation_reason: null,
  is_active: true,
};
const model = {
  authorities: [{ profile_id: "auth-1", name: "Prefeitura" }],
  schools: [
    {
      profile_id: "school-1",
      name: "Escola",
      school_network: "municipal",
      inep_code: "123",
    },
  ],
  scopes: [scope],
};
const grantInput = {
  authorityProfileId: "auth-1",
  targetProfileId: "school-1",
  authorityKind: "municipal_secretariat" as const,
  evidenceUrl: "https://example.gov.br/ato",
  grantReason: "ato oficial publicado",
};

beforeEach(() => vi.clearAllMocks());

describe("institution scope ack/model honesty onda306", () => {
  it("accepts a proven model, including proven empty", async () => {
    mocks.broker.mockResolvedValueOnce(model);
    await expect(getBusinessInstitutionScopeAdminModel()).resolves.toEqual(model);
    mocks.broker.mockResolvedValueOnce({ authorities: [], schools: [], scopes: [] });
    await expect(getBusinessInstitutionScopeAdminModel()).resolves.toEqual({
      authorities: [],
      schools: [],
      scopes: [],
    });
  });

  it.each([
    ["non-array scopes", { ...model, scopes: null }],
    ["is_active string", { ...model, scopes: [{ ...scope, is_active: "false" }] }],
    [
      "active but revoked",
      { ...model, scopes: [{ ...scope, revoked_at: "2026-02-01T00:00:00Z", revocation_reason: "fim" }] },
    ],
    ["revoked without proof", { ...model, scopes: [{ ...scope, is_active: false }] }],
    ["unknown kind", { ...model, scopes: [{ ...scope, authority_kind: "boss" }] }],
    ["javascript evidence", { ...model, scopes: [{ ...scope, evidence_url: "javascript:alert(1)" }] }],
    ["self scope", { ...model, scopes: [{ ...scope, target_profile_id: "auth-1" }] }],
    ["duplicate scope", { ...model, scopes: [scope, scope] }],
    [
      "duplicate active pair",
      { ...model, scopes: [scope, { ...scope, scope_id: "scope-2" }] },
    ],
    ["duplicate authority", { ...model, authorities: [model.authorities[0], model.authorities[0]] }],
  ])("malformed model (%s) is error null, never shown", async (_name, payload) => {
    mocks.broker.mockResolvedValue(payload);
    await expect(getBusinessInstitutionScopeAdminModel()).resolves.toBeNull();
  });

  it("grant success only with non-empty id ack; params trimmed", async () => {
    mocks.broker.mockResolvedValue(" scope-9 ");
    await expect(
      grantBusinessInstitutionScope({ ...grantInput, grantReason: "  ato oficial publicado  " }),
    ).resolves.toBe("scope-9");
    expect(mocks.broker.mock.calls[0][0].params.grantReason).toBe("ato oficial publicado");
    for (const ack of ["", "   ", null, {}, true, 42]) {
      mocks.broker.mockResolvedValue(ack);
      await expect(grantBusinessInstitutionScope(grantInput)).resolves.toBeNull();
    }
  });

  it("grant invalid input never reaches broker", async () => {
    for (const input of [
      { ...grantInput, authorityProfileId: " " },
      { ...grantInput, targetProfileId: "auth-1" },
      { ...grantInput, evidenceUrl: "javascript:alert(1)" },
      { ...grantInput, grantReason: "curto" },
      { ...grantInput, authorityKind: "boss" as never },
    ]) {
      await expect(grantBusinessInstitutionScope(input)).resolves.toBeNull();
    }
    expect(mocks.broker).not.toHaveBeenCalled();
  });

  it("revoke success only with ack true", async () => {
    mocks.broker.mockResolvedValue(true);
    await expect(revokeBusinessInstitutionScope(" scope-1 ", " motivo suficiente ")).resolves.toBe(true);
    expect(mocks.broker.mock.calls[0][0].params).toEqual({
      scopeId: "scope-1",
      revocationReason: "motivo suficiente",
    });
    for (const ack of [false, null, "true", 1, {}]) {
      mocks.broker.mockResolvedValue(ack);
      await expect(
        revokeBusinessInstitutionScope("scope-1", "motivo suficiente"),
      ).resolves.toBe(false);
    }
  });

  it("revoke invalid input never reaches broker; broker error is false", async () => {
    await expect(revokeBusinessInstitutionScope(" ", "motivo suficiente")).resolves.toBe(false);
    await expect(revokeBusinessInstitutionScope("scope-1", "curto")).resolves.toBe(false);
    expect(mocks.broker).not.toHaveBeenCalled();
    mocks.broker.mockRejectedValue(new Error("down"));
    await expect(revokeBusinessInstitutionScope("scope-1", "motivo suficiente")).resolves.toBe(false);
  });
});
