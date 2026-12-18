import { describe, expect, it } from "vitest";
import { buildIdentityRecord } from "./AdminProfileGovernancePresentation";
import {
  buildIdentityIssues,
  resolveProfileVisibility,
} from "./AdminProfileGovernanceUtils";

const baseRecordPayload = {
  roles: [],
  subscription: null,
  accountProfileCount: 1,
  usernameHistoryCount: 0,
  memberCount: 0,
  linkedEntities: [],
  hasNotificationSettings: true,
};

describe("onda352 ativo/publico desconhecidos nao sao inventados", () => {
  it("is_public sem boolean provado nao afirma publico nem privado", () => {
    for (const is_public of [null, undefined, "true", "false", 1, 0]) {
      expect(resolveProfileVisibility({ is_public })).toBeNull();
    }
    expect(resolveProfileVisibility({ is_public: true })).toBe(true);
    expect(resolveProfileVisibility({ is_public: false })).toBe(false);
  });

  it("registro sem is_active/is_public provados expoe null e sem URL publica", () => {
    for (const value of [null, undefined, "true", 1, 0]) {
      const record = buildIdentityRecord({
        ...baseRecordPayload,
        profile: {
          id: "p1",
          user_id: "u1",
          username: "alguem",
          is_active: value,
          is_public: value,
        },
      });
      expect(record.isActive).toBeNull();
      expect(record.isPublic).toBeNull();
      expect(record.publicUrl).toBeNull();
    }
  });

  it("boolean provado e preservado e URL publica exige is_public true", () => {
    const activePublic = buildIdentityRecord({
      ...baseRecordPayload,
      profile: {
        id: "p1",
        user_id: "u1",
        username: "alguem",
        is_active: true,
        is_public: true,
      },
    });
    expect(activePublic.isActive).toBe(true);
    expect(activePublic.isPublic).toBe(true);
    expect(activePublic.publicUrl).not.toBeNull();

    const inactivePrivate = buildIdentityRecord({
      ...baseRecordPayload,
      profile: {
        id: "p1",
        user_id: "u1",
        username: "alguem",
        is_active: false,
        is_public: false,
      },
    });
    expect(inactivePrivate.isActive).toBe(false);
    expect(inactivePrivate.isPublic).toBe(false);
    expect(inactivePrivate.publicUrl).toBeNull();
  });

  it("issues publicas so com is_public true provado", () => {
    for (const is_public of [null, undefined, "true", 1]) {
      const issues = buildIdentityIssues({
        profile: { is_public, is_active: true },
        accountProfileCount: 1,
        hasNotificationSettings: true,
      });
      expect(issues).not.toContain("public_without_username");
      expect(issues).not.toContain("public_unverified");
    }
    // Verificado desconhecido tambem nao vira "nao verificado".
    expect(
      buildIdentityIssues({
        profile: { is_public: true, is_active: true },
        accountProfileCount: 1,
        hasNotificationSettings: true,
      }),
    ).not.toContain("public_unverified");
    const proven = buildIdentityIssues({
      profile: { is_public: true, is_active: true, is_verified: false },
      accountProfileCount: 1,
      hasNotificationSettings: true,
    });
    expect(proven).toContain("public_without_username");
    expect(proven).toContain("public_unverified");
  });
});
