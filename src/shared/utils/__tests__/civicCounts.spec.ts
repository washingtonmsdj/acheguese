import { describe, expect, it } from "vitest";

import { PostAdapter } from "@/core/posts/adapters/PostAdapter";
import * as postCounts from "../postCounts";
import { sanitizePostCount } from "../postCounts";

const baseReport = {
  id: "report-1",
  profile_id: "profile-1",
  type: "buraco",
  description: "Buraco na rua",
  location: "Nordeste de Amaralina",
  status: "aberto",
  urgency: "alta",
  created_at: "2026-12-12T00:00:00.000Z",
};

describe("nextUpvoteCount aposentado (onda 7)", () => {
  it("o helper de +1 local sem toggle/persistência não existe mais", () => {
    expect(
      (postCounts as Record<string, unknown>).nextUpvoteCount,
    ).toBeUndefined();
  });
});

describe("PostAdapter.fromCivicReport: upvotes saneado (onda 6)", () => {
  it("mantém upvotes válido", () => {
    const post = PostAdapter.fromCivicReport({ ...baseReport, upvotes: 12 });
    expect(post.upvotes).toBe(12);
  });

  it("negativo, fracionário e NaN não chegam na view", () => {
    expect(
      PostAdapter.fromCivicReport({ ...baseReport, upvotes: -3 }).upvotes,
    ).toBe(0);
    expect(
      PostAdapter.fromCivicReport({ ...baseReport, upvotes: 2.9 }).upvotes,
    ).toBe(2);
    expect(
      PostAdapter.fromCivicReport({ ...baseReport, upvotes: Number.NaN })
        .upvotes,
    ).toBe(0);
  });
});

describe("sanitizePostCount aplicado aos contadores cívicos (onda 6)", () => {
  it("support/comments/report sujos viram ausência segura", () => {
    expect(sanitizePostCount(-1)).toBe(0);
    expect(sanitizePostCount(Number.NaN)).toBe(0);
    expect(sanitizePostCount(null)).toBe(0);
    expect(sanitizePostCount(5.7)).toBe(5);
  });
});
