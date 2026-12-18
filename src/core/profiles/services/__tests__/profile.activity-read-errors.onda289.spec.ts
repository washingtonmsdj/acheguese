import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "order", "range"]) {
        builder[method] = () => builder;
      }
      builder.then = (
        resolve: (value: typeof mocks.result) => unknown,
      ) => Promise.resolve(mocks.result).then(resolve);
      return builder;
    },
  },
}));

import {
  getUserLikeActivityQuery,
  getUserPollVoteActivityQuery,
  getUserSaveActivityQuery,
} from "../profile.activity.queries";

const queries = [
  ["likes", () => getUserLikeActivityQuery("profile-1", 0, 19)],
  ["salvos", () => getUserSaveActivityQuery("profile-1", 0, 19)],
  ["votos", () => getUserPollVoteActivityQuery("user-1", 0, 19)],
] as const;

describe("atividade do perfil: erro de leitura não é timeline vazia (onda 289A)", () => {
  beforeEach(() => {
    mocks.result = { data: null, error: null };
  });

  it.each(queries)("%s: propaga erro em vez de retornar []", async (_label, run) => {
    const failure = { message: "RLS/network failure" };
    mocks.result = { data: null, error: failure };
    await expect(run()).rejects.toBe(failure);
  });

  it.each(queries)("%s: vazio confirmado continua []", async (_label, run) => {
    mocks.result = { data: [], error: null };
    await expect(run()).resolves.toEqual([]);
  });

  it("preserva registros reais de likes", async () => {
    const row = { id: "like-1", created_at: "2026-12-18T00:00:00Z", post: null };
    mocks.result = { data: [row], error: null };
    await expect(getUserLikeActivityQuery("profile-1", 0, 19)).resolves.toEqual([row]);
  });
});
