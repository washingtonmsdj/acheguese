import { describe, expect, it } from "vitest";

import { PostAdapter } from "@/core/posts/adapters/PostAdapter";

// Recorte do antigo civicCounts.spec.ts (shared/utils/__tests__): os blocos de
// PostAdapter vivem na camada do adapter; o spec de shared cobre so postCounts.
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
