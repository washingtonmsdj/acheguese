import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 299B — fila de moderação do grupo: erro de leitura não é fila vazia.
// getGroupMessageReports engolia qualquer falha e retornava [], então o
// painel afirmava "0 denúncia(s) pendente(s) / Sem denúncias no momento"
// mesmo com a leitura quebrada (RLS/rede). O único consumidor é react-query
// (useGroupMessageReports), que sabe representar isError.

const state: { result: { data: unknown; error: unknown } } = {
  result: { data: [], error: null },
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.order = () => builder;
      builder.limit = () => Promise.resolve(state.result);
      return builder;
    },
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "p1" })),
  },
}));

import { SocialGroupInteractionsService } from "./SocialGroupInteractionsService";

describe("getGroupMessageReports — erro ≠ vazio", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
  });

  it("propaga o erro do banco em vez de retornar fila vazia", async () => {
    state.result = {
      data: null,
      error: { code: "42501", message: "permission denied" },
    };
    await expect(
      SocialGroupInteractionsService.getGroupMessageReports("g1"),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("sucesso vazio continua vazio", async () => {
    await expect(
      SocialGroupInteractionsService.getGroupMessageReports("g1"),
    ).resolves.toEqual({ items: [], hasMore: false });
  });

  it("sucesso com denúncias retorna as denúncias", async () => {
    state.result = {
      data: [
        {
          id: "r1",
          message_id: "m1",
          reason: "spam",
          details: null,
          status: "pending",
          moderation_history: [],
          created_at: "2026-01-01T00:00:00Z",
          message: null,
        },
      ],
      error: null,
    };
    const { items: reports, hasMore } =
      await SocialGroupInteractionsService.getGroupMessageReports("g1");
    expect(reports).toHaveLength(1);
    expect(reports[0].id).toBe("r1");
    expect(hasMore).toBe(false);
  });
});
