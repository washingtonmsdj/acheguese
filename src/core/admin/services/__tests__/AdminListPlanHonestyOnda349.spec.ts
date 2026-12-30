import { describe, expect, it } from "vitest";
import { buildIdentityRecord } from "../AdminProfileGovernancePresentation";
import type { RawRecord } from "../AdminProfileGovernanceTypes";

function record(subscription?: RawRecord | null) {
  return buildIdentityRecord({
    profile: { id: "profile-1", user_id: "user-1" },
    roles: [],
    subscription,
    accountProfileCount: 1,
    usernameHistoryCount: 0,
    memberCount: 0,
    linkedEntities: [],
    hasNotificationSettings: false,
  });
}

describe("admin identity list plan honesty (onda 349A)", () => {
  it("sem assinatura ativa provada nao inventa basic/implicit_basic", () => {
    const result = record(null);
    expect(result.activePlan).toBeNull();
    expect(result.subscriptionStatus).toBeNull();
  });

  it("campos ausentes ou fora do contrato sao desconhecidos", () => {
    const result = record({ plan_type: "  ", status: 123 });
    expect(result.activePlan).toBeNull();
    expect(result.subscriptionStatus).toBeNull();
  });

  it("basic provado continua basic, distinto do desconhecido", () => {
    const result = record({ plan_type: "basic", status: "active" });
    expect(result.activePlan).toBe("basic");
    expect(result.subscriptionStatus).toBe("active");
  });

  it("plano/status provados sao preservados", () => {
    const result = record({ plan_type: " premium ", status: "trialing" });
    expect(result.activePlan).toBe("premium");
    expect(result.subscriptionStatus).toBe("trialing");
  });
});
