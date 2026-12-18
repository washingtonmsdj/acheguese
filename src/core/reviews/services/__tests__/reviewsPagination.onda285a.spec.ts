import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 285A (Empresas/reviews): paginação real no SSOT.
 * Antes getReviewsForProfile só tinha limit (cap 100) e quem paginava
 * fazia slice em memória com fetch capado — offset >= 100 devolvia
 * vazio falso mesmo havendo avaliações. Agora offset vira range no
 * banco e erro continua propagando (erro != vazio).
 */

const rangeCalls: Array<[number, number]> = [];
let nextResult: { data: unknown; error: unknown } = { data: [], error: null };

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => chain;
      chain.range = (from: number, to: number) => {
        rangeCalls.push([from, to]);
        return Promise.resolve(nextResult);
      };
      chain.limit = () => Promise.resolve(nextResult);
      return chain;
    },
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { getReviewsByReviewer, getReviewsForProfile } from "../reviews.queries";

function row(id: string) {
  return {
    id,
    reviewed_profile_id: "biz-1",
    reviewer_profile_id: "user-1",
    rating: 5,
    comment: "ótimo",
    review_type: "business",
    status: "active",
    photos: [],
    business_response: null,
    business_response_at: null,
    order_id: null,
    helpful_count: 0,
    not_helpful_count: 0,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    reviewed_profile: null,
    reviewer_profile: { id: "user-1", name: "Ana", avatar_url: null },
  };
}

describe("reviews pagination onda285a", () => {
  beforeEach(() => {
    rangeCalls.length = 0;
    nextResult = { data: [row("r1")], error: null };
  });

  it("offset além de 100 vira range no banco, sem vazio falso", async () => {
    const reviews = await getReviewsForProfile("biz-1", "business", 20, 140);
    expect(rangeCalls).toEqual([[140, 159]]);
    expect(reviews.map((r) => r.id)).toEqual(["r1"]);
  });

  it("default continua primeira página (compatível com chamadores atuais)", async () => {
    await getReviewsForProfile("biz-1", "business");
    expect(rangeCalls).toEqual([[0, 49]]);
  });

  it("offset inválido normaliza para 0 e limit continua capado em 100", async () => {
    await getReviewsForProfile("biz-1", "business", 500, -3);
    expect(rangeCalls).toEqual([[0, 99]]);
    await getReviewsByReviewer("user-1", "business", 10, Number.NaN);
    expect(rangeCalls[1]).toEqual([0, 9]);
  });

  it("erro do banco propaga, não vira lista vazia", async () => {
    nextResult = { data: null, error: new Error("boom") };
    await expect(
      getReviewsForProfile("biz-1", "business", 20, 0),
    ).rejects.toThrow("boom");
  });
});
