import { describe, expect, it } from "vitest";

import {
  nextLikeCount,
  resolvePostCounts,
  sanitizePostCount,
} from "../postCounts";

describe("sanitizePostCount (onda 5)", () => {
  it("mantém inteiro válido", () => {
    expect(sanitizePostCount(7)).toBe(7);
    expect(sanitizePostCount(0)).toBe(0);
  });

  it("fracionário vira piso", () => {
    expect(sanitizePostCount(2.9)).toBe(2);
  });

  it("negativo, NaN, Infinity e não-número viram 0 (ausência segura)", () => {
    expect(sanitizePostCount(-3)).toBe(0);
    expect(sanitizePostCount(Number.NaN)).toBe(0);
    expect(sanitizePostCount(Number.POSITIVE_INFINITY)).toBe(0);
    expect(sanitizePostCount(null)).toBe(0);
    expect(sanitizePostCount(undefined)).toBe(0);
    expect(sanitizePostCount("12")).toBe(0);
  });
});

describe("resolvePostCounts (onda 5)", () => {
  it("saneia os três contadores do post de uma vez", () => {
    expect(
      resolvePostCounts({
        likes_count: -1,
        comments_count: 4.5,
        confirmations_count: Number.NaN,
      }),
    ).toEqual({ likes_count: 0, comments_count: 4, confirmations_count: 0 });
  });

  it("ausência vira 0 nos três", () => {
    expect(resolvePostCounts({})).toEqual({
      likes_count: 0,
      comments_count: 0,
      confirmations_count: 0,
    });
  });
});

describe("nextLikeCount (onda 5)", () => {
  it("curtir soma 1 sobre a base saneada", () => {
    expect(nextLikeCount(3, false)).toBe(4);
    expect(nextLikeCount(Number.NaN, false)).toBe(1);
    expect(nextLikeCount(-2, false)).toBe(1);
  });

  it("descurtir subtrai 1 sem passar de 0", () => {
    expect(nextLikeCount(3, true)).toBe(2);
    expect(nextLikeCount(0, true)).toBe(0);
    expect(nextLikeCount(2.5, true)).toBe(1);
  });
});
