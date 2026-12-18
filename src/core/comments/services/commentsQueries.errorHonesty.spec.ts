import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null, error: null, count: null } as {
    data: unknown;
    error: { code?: string; message: string } | null;
    count: number | null;
  },
}));

vi.mock("@/integrations/supabase", () => {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "range", "gte", "lte"]) {
    chain[method] = () => chain;
  }
  chain.single = () => Promise.resolve(state.result);
  chain.then = (
    resolve: (value: typeof state.result) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(state.result).then(resolve, reject);
  return { supabase: { from: () => chain } };
});

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import {
  getCommentById,
  getCommentCountByAuthor,
  getCommentsByAuthor,
  getCommentsByPost,
  getCommentsCount,
} from "./comments.queries";

const dbError = { code: "42501", message: "permission denied" };

describe("comments.queries — erro nunca vira vazio/zero", () => {
  beforeEach(() => {
    state.result = { data: null, error: dbError, count: null };
  });

  it("getCommentsByPost propaga o erro (não retorna [])", async () => {
    await expect(getCommentsByPost("post-1")).rejects.toMatchObject(dbError);
  });

  it("getCommentsCount propaga o erro (não retorna 0)", async () => {
    await expect(getCommentsCount("post-1")).rejects.toMatchObject(dbError);
  });

  it("getCommentCountByAuthor propaga o erro (não retorna 0)", async () => {
    await expect(getCommentCountByAuthor("profile-1")).rejects.toMatchObject(
      dbError,
    );
  });

  it("getCommentsByAuthor propaga o erro (não retorna [])", async () => {
    await expect(getCommentsByAuthor("profile-1")).rejects.toMatchObject(
      dbError,
    );
  });

  it("getCommentById propaga erro real, mas ausência (PGRST116) é null", async () => {
    await expect(getCommentById("c-1")).rejects.toMatchObject(dbError);
    state.result = {
      data: null,
      error: { code: "PGRST116", message: "no rows" },
      count: null,
    };
    await expect(getCommentById("c-1")).resolves.toBeNull();
  });

  it("sucesso vazio continua vazio/zero de verdade", async () => {
    state.result = { data: [], error: null, count: 0 };
    await expect(getCommentsByPost("post-1")).resolves.toEqual({ comments: [], nextCursor: null });
    await expect(getCommentsCount("post-1")).resolves.toBe(0);
    await expect(getCommentsByAuthor("profile-1")).resolves.toEqual([]);
  });
});
