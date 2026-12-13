import { describe, expect, it } from "vitest";

import * as postCounts from "../postCounts";
import { sanitizePostCount } from "../postCounts";

// Os blocos de PostAdapter.fromCivicReport vivem na camada do adapter:
// src/core/posts/adapters/__tests__/PostAdapter.fromCivicReport.spec.ts.
describe("nextUpvoteCount aposentado (onda 7)", () => {
  it("o helper de +1 local sem toggle/persistência não existe mais", () => {
    expect(
      (postCounts as Record<string, unknown>).nextUpvoteCount,
    ).toBeUndefined();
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
