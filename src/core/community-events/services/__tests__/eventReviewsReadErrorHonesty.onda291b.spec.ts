import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 291B (resíduo 290B) — getReviews: erro != sem avaliações.
 * Antes: qualquer falha devolvia [] e o detalhe exibia "0.0 /
 * nenhuma avaliação" como sucesso falso.
 */

const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.order = async () => state.result;
      return builder;
    },
  },
}));

vi.mock("@/core/engagement/services/ProfileSavedEntityService", () => ({
  ProfileSavedEntityService: {},
}));
vi.mock("@/core/community-events/services/EventMutationService", () => ({
  eventMutationService: {},
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { EventEngagementService } from "../EventEngagementService";

const dbError = { message: "connection reset", code: "08006" };

beforeEach(() => {
  state.result = { data: null, error: null };
});

describe("getReviews — erro != lista vazia/0", () => {
  it("propaga falha de leitura em vez de []", async () => {
    state.result = { data: null, error: dbError };
    await expect(EventEngagementService.getReviews("e1")).rejects.toThrow(
      /carregar as avaliacoes/i,
    );
  });

  it("[] só quando a consulta responde vazia", async () => {
    state.result = { data: [], error: null };
    await expect(EventEngagementService.getReviews("e1")).resolves.toEqual([]);
  });

  it("mapeia avaliações ativas e descarta não-ativas (fail-closed)", async () => {
    state.result = {
      data: [
        {
          id: "r1", event_id: "e1", reviewer_profile_id: "p1", rating: 5,
          comment: "Muito bom mesmo", helpful_count: 2,
          created_at: "2026-12-18T12:00:00.000Z", status: "active",
          profiles: { display_name: "Ana", avatar_url: null, verified: true },
        },
        {
          id: "r2", event_id: "e1", reviewer_profile_id: "p2", rating: 1,
          comment: "Oculta nao entra", helpful_count: 0,
          created_at: "2026-12-18T12:00:00.000Z", status: "hidden",
          profiles: null,
        },
      ],
      error: null,
    };
    const reviews = await EventEngagementService.getReviews("e1");
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({ id: "r1", rating: 5, userName: "Ana" });
  });
});
