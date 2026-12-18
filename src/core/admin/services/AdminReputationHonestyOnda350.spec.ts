import { describe, expect, it } from "vitest";
import {
  buildIdentityRecord,
  buildReputationSources,
} from "./AdminProfileGovernancePresentation";
import { normalizeNumber } from "./AdminProfileGovernanceUtils";

const baseRecordPayload = {
  roles: [],
  subscription: null,
  accountProfileCount: 1,
  usernameHistoryCount: 0,
  memberCount: 0,
  linkedEntities: [],
  hasNotificationSettings: false,
};

describe("onda350 reputacao desconhecida != 0", () => {
  it("normalizeNumber nao fabrica numero de null/vazio/booleano", () => {
    expect(normalizeNumber(null)).toBeNull();
    expect(normalizeNumber(undefined)).toBeNull();
    expect(normalizeNumber("")).toBeNull();
    expect(normalizeNumber(true)).toBeNull();
    expect(normalizeNumber("abc")).toBeNull();
    expect(normalizeNumber(Number.NaN)).toBeNull();
    expect(normalizeNumber(0)).toBe(0);
    expect(normalizeNumber(4.5)).toBe(4.5);
    expect(normalizeNumber("4.50")).toBe(4.5);
  });

  it("registro sem reputation provada nao afirma score 0", () => {
    const unknown = buildIdentityRecord({
      ...baseRecordPayload,
      profile: { id: "p1", user_id: "u1", reputation: null },
    });
    expect(unknown.reputation).toBeNull();

    const provenZero = buildIdentityRecord({
      ...baseRecordPayload,
      profile: { id: "p1", user_id: "u1", reputation: 0 },
    });
    expect(provenZero.reputation).toBe(0);
  });

  it("fontes sem sinal ficam missing com score/volume desconhecidos", () => {
    const sources = buildReputationSources({
      profile: {
        id: "p1",
        reputation: null,
        passenger_rating: null,
        passenger_completed_rides: null,
      },
      linkedEntities: [],
      driverReputation: { avg_rating: null, total_rides: null },
      businessReviews: null,
      professionalReviews: null,
    });
    const byOrigin = new Map(sources.map((source) => [source.origin, source]));

    expect(byOrigin.get("profile_aggregate")?.score).toBeNull();
    expect(byOrigin.get("passenger_mobility")?.status).toBe("missing");
    expect(byOrigin.get("passenger_mobility")?.score).toBeNull();
    expect(byOrigin.get("passenger_mobility")?.volume).toBeNull();
    expect(byOrigin.get("driver_mobility")?.status).toBe("missing");
    expect(byOrigin.get("driver_mobility")?.volume).toBeNull();
    expect(byOrigin.get("business_reviews")?.volume).toBeNull();
    expect(byOrigin.get("professional_reviews")?.volume).toBeNull();
  });

  it("zero provado e contagem provada sao preservados", () => {
    const sources = buildReputationSources({
      profile: {
        id: "p1",
        reputation: 0,
        passenger_rating: 0,
        passenger_completed_rides: 3,
      },
      linkedEntities: [],
      driverReputation: { avg_rating: "4.50", total_rides: 0 },
      businessReviews: { count: 0, average: null },
      professionalReviews: { count: 2, average: 5 },
    });
    const byOrigin = new Map(sources.map((source) => [source.origin, source]));

    expect(byOrigin.get("profile_aggregate")?.score).toBe(0);
    expect(byOrigin.get("passenger_mobility")?.score).toBe(0);
    expect(byOrigin.get("passenger_mobility")?.volume).toBe(3);
    expect(byOrigin.get("driver_mobility")?.score).toBe(4.5);
    expect(byOrigin.get("driver_mobility")?.volume).toBe(0);
    expect(byOrigin.get("business_reviews")?.volume).toBe(0);
    expect(byOrigin.get("professional_reviews")?.volume).toBe(2);
  });

  it("contagem fora do contrato vira desconhecida, nao volume", () => {
    const sources = buildReputationSources({
      profile: {
        id: "p1",
        passenger_completed_rides: -2,
      },
      linkedEntities: [],
      driverReputation: { total_rides: 1.5 },
    });
    const byOrigin = new Map(sources.map((source) => [source.origin, source]));

    expect(byOrigin.get("passenger_mobility")?.volume).toBeNull();
    expect(byOrigin.get("driver_mobility")?.volume).toBeNull();
    expect(byOrigin.get("driver_mobility")?.notes).toEqual([]);
  });
});
