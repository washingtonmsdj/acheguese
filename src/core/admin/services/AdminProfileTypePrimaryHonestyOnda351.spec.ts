import { describe, expect, it } from "vitest";
import {
  buildIdentityRecord,
  buildPreferenceScopes,
  buildResidenceSummary,
} from "./AdminProfileGovernancePresentation";

const baseRecordPayload = {
  roles: [],
  subscription: null,
  accountProfileCount: 1,
  usernameHistoryCount: 0,
  memberCount: 0,
  linkedEntities: [],
  hasNotificationSettings: false,
};

describe("onda351 tipo/primario desconhecidos nao sao inventados", () => {
  it("registro sem profile_type provado nao afirma personal", () => {
    for (const profile_type of [null, undefined, "", "   ", 123, true]) {
      const record = buildIdentityRecord({
        ...baseRecordPayload,
        profile: { id: "p1", user_id: "u1", profile_type },
      });
      expect(record.profileType).toBeNull();
    }
  });

  it("profile_type provado e preservado", () => {
    for (const profile_type of ["personal", "business", "professional", "driver"]) {
      const record = buildIdentityRecord({
        ...baseRecordPayload,
        profile: { id: "p1", user_id: "u1", profile_type },
      });
      expect(record.profileType).toBe(profile_type);
    }
  });

  it("residencia sem is_primary provado nao afirma primaria", () => {
    for (const is_primary of [null, undefined, "true", 1, 0]) {
      const residence = buildResidenceSummary({ id: "r1", location_id: "l1", is_primary });
      expect(residence?.isPrimary).toBeNull();
    }
    expect(buildResidenceSummary({ id: "r1", location_id: "l1", is_primary: true })?.isPrimary).toBe(true);
    expect(buildResidenceSummary({ id: "r1", location_id: "l1", is_primary: false })?.isPrimary).toBe(false);
  });

  it("tipo desconhecido nao habilita escopos de business/professional/driver", () => {
    const scopes = buildPreferenceScopes({
      profile: { id: "p1", profile_type: null },
      linkedEntities: [],
      notificationSettings: null,
    });
    const fields = new Map(scopes.flatMap((scope) => scope.fields).map((field) => [field.key, field]));
    expect(fields.get("show_business_links")?.state).toBe("not_applicable");
    expect(fields.get("show_professional_links")?.state).toBe("not_applicable");
    expect(fields.get("show_driver_rating_public")?.state).toBe("not_applicable");

    const business = buildPreferenceScopes({
      profile: { id: "p1", profile_type: "business" },
      linkedEntities: [],
      notificationSettings: null,
    });
    const businessFields = new Map(
      business.flatMap((scope) => scope.fields).map((field) => [field.key, field]),
    );
    expect(businessFields.get("show_business_links")?.state).not.toBe("not_applicable");
    expect(businessFields.get("show_professional_links")?.state).toBe("not_applicable");
  });
});
