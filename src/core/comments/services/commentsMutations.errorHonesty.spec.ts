import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null, error: null } as {
    data: unknown;
    error: { code?: string; message: string } | null;
  },
}));

vi.mock("@/integrations/supabase", () => {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "insert", "update", "delete", "eq"]) {
    chain[method] = () => chain;
  }
  chain.single = () => Promise.resolve(state.result);
  chain.then = (
    resolve: (value: typeof state.result) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(state.result).then(resolve, reject);
  return { supabase: { from: () => chain } };
});

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: () => Promise.resolve({ id: "profile-1" }),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import {
  createComment,
  deleteComment,
  updateComment,
} from "./comments.mutations";

const dbError = { code: "42501", message: "permission denied" };
const POST_ID = "11111111-1111-4111-8111-111111111111";
const row = {
  id: "c-1",
  post_id: POST_ID,
  author_profile_id: "profile-1",
  content: "oi bairro",
  parent_id: null,
  likes_count: 0,
  created_at: "2026-12-18T00:00:00Z",
  updated_at: "2026-12-18T00:00:00Z",
};

describe("comments.mutations — erro nunca vira null/false", () => {
  beforeEach(() => {
    state.result = { data: null, error: dbError };
  });

  it("createComment propaga erro do servidor (não retorna null)", async () => {
    await expect(
      createComment({ post_id: POST_ID, content: "oi bairro" }),
    ).rejects.toMatchObject(dbError);
  });

  it("updateComment propaga erro do servidor (não retorna null)", async () => {
    await expect(
      updateComment("c-1", { content: "texto novo" }),
    ).rejects.toMatchObject(dbError);
  });

  it("deleteComment propaga erro do servidor (não retorna false)", async () => {
    await expect(deleteComment("c-1")).rejects.toMatchObject(dbError);
  });

  it("createComment sem linha confirmada rejeita, nunca sucesso vazio", async () => {
    state.result = { data: null, error: null };
    await expect(
      createComment({ post_id: POST_ID, content: "oi bairro" }),
    ).rejects.toMatchObject({ code: "COMMENT_CREATE_UNCONFIRMED" });
  });

  it("sucesso real continua sucesso; delete de 0 linhas é false honesto", async () => {
    state.result = { data: row, error: null };
    await expect(
      createComment({ post_id: POST_ID, content: "oi bairro" }),
    ).resolves.toEqual(row);
    await expect(
      updateComment("c-1", { content: "texto novo" }),
    ).resolves.toEqual(row);

    state.result = { data: [{ id: "c-1" }], error: null };
    await expect(deleteComment("c-1")).resolves.toBe(true);

    state.result = { data: [], error: null };
    await expect(deleteComment("c-1")).resolves.toBe(false);
  });
});
