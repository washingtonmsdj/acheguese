import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 310B — chat do grupo: erro de leitura != conversa vazia.
// getGroupMessages engolia qualquer erro e devolvia []: o chat afirmava
// "Nenhuma mensagem ainda / Seja o primeiro a dizer olá!" numa falha
// transitória, sem retry. E se só a leitura de reações falhasse, cada
// mensagem ganhava likes_count=0/is_liked=false inventados.
// Mesmo padrão dos vizinhos já corrigidos (290B membros, 291B
// membership/mensagem por id, 299B denúncias): relançar para a query
// expor erro + retry.

const state: {
  messagesResult: { data: unknown; error: unknown };
  rpcResult: { data: unknown; error: unknown };
} = {
  messagesResult: { data: [], error: null },
  rpcResult: { data: [], error: null },
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.order = () => builder;
      builder.range = () => builder;
      builder.then = (
        onFulfilled: (value: typeof state.messagesResult) => unknown,
      ) => Promise.resolve(state.messagesResult).then(onFulfilled);
      return builder;
    },
    rpc: () => Promise.resolve(state.rpcResult),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "p1" })),
  },
}));

import { SocialGroupInteractionsService } from "./SocialGroupInteractionsService";

const message = {
  id: "m1",
  group_id: "g1",
  sender_profile_id: "p2",
  content: "oi",
  created_at: "2026-12-18T00:00:00Z",
};

describe("getGroupMessages — erro != conversa vazia", () => {
  beforeEach(() => {
    state.messagesResult = { data: [], error: null };
    state.rpcResult = { data: [], error: null };
  });

  it("erro na leitura das mensagens relança, não devolve []", async () => {
    state.messagesResult = {
      data: null,
      error: { code: "57014", message: "statement timeout" },
    };
    await expect(
      SocialGroupInteractionsService.getGroupMessages("g1"),
    ).rejects.toMatchObject({ message: "statement timeout" });
  });

  it("grupo sem mensagens continua [] legítimo", async () => {
    await expect(
      SocialGroupInteractionsService.getGroupMessages("g1"),
    ).resolves.toEqual([]);
  });

  it("erro nas reações relança, não inventa likes_count=0", async () => {
    state.messagesResult = { data: [message], error: null };
    state.rpcResult = {
      data: null,
      error: { code: "57014", message: "reactions timeout" },
    };
    await expect(
      SocialGroupInteractionsService.getGroupMessages("g1"),
    ).rejects.toMatchObject({ message: "reactions timeout" });
  });

  it("mensagens + reações ok mapeiam contagem real", async () => {
    state.messagesResult = { data: [message], error: null };
    state.rpcResult = {
      data: [{ message_id: "m1", likes_count: 3, is_liked: true }],
      error: null,
    };
    const result = await SocialGroupInteractionsService.getGroupMessages("g1");
    expect(result).toHaveLength(1);
    expect(result[0].likes_count).toBe(3);
    expect(result[0].is_liked).toBe(true);
  });
});
