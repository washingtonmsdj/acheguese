import { describe, expect, it } from "vitest";

import {
  SAFETY_RIDE_SHARE_POLICY,
  assessSharedRideLocationFreshness,
  formatSharedRideLocationAge,
} from "./rideSharePolicy";

const NOW = Date.parse("2026-12-18T12:00:00.000Z");
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

describe("assessSharedRideLocationFreshness — live only while fresh", () => {
  it("recent location is fresh", () => {
    expect(assessSharedRideLocationFreshness(at(-30_000), NOW)).toEqual({
      state: "fresh",
      ageMs: 30_000,
    });
  });

  it("boundary at the policy limit is fresh, beyond it is stale", () => {
    expect(
      assessSharedRideLocationFreshness(
        at(-SAFETY_RIDE_SHARE_POLICY.locationFreshMaxAgeMs),
        NOW,
      ).state,
    ).toBe("fresh");
    expect(
      assessSharedRideLocationFreshness(
        at(-SAFETY_RIDE_SHARE_POLICY.locationFreshMaxAgeMs - 1),
        NOW,
      ).state,
    ).toBe("stale");
  });

  it("hours-old location is stale with its real age", () => {
    expect(assessSharedRideLocationFreshness(at(-2 * 3_600_000), NOW)).toEqual({
      state: "stale",
      ageMs: 2 * 3_600_000,
    });
  });

  it("missing, unparseable or implausibly future timestamps are unknown, never fresh", () => {
    expect(assessSharedRideLocationFreshness(undefined, NOW).state).toBe("unknown");
    expect(assessSharedRideLocationFreshness(null, NOW).state).toBe("unknown");
    expect(assessSharedRideLocationFreshness("not-a-date", NOW).state).toBe("unknown");
    expect(assessSharedRideLocationFreshness(at(10 * 60_000), NOW).state).toBe(
      "unknown",
    );
  });

  it("small clock skew is clamped to age zero", () => {
    expect(assessSharedRideLocationFreshness(at(5_000), NOW)).toEqual({
      state: "fresh",
      ageMs: 0,
    });
  });

  it("formats ages for the public label", () => {
    expect(formatSharedRideLocationAge(30_000)).toBe("há 30 s");
    expect(formatSharedRideLocationAge(12 * 60_000)).toBe("há 12 min");
    expect(formatSharedRideLocationAge(75 * 60_000)).toBe("há 1 h 15 min");
  });
});
