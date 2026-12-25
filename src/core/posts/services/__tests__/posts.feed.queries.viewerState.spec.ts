/**
 * Onda 339B — Comunidade-1: o feed não devolvia o estado do viewer.
 *
 * `getFeed` selecionava contadores mas nunca `is_liked`/`is_saved`, então
 * todo card nascia "não curtido/não salvo" mesmo para quem já tinha
 * curtido/salvado — e o clique seguinte (otimista a partir de `false`)
 * mostrava curtir enquanto o servidor descurtia. Os helpers em lote do
 * owner de engajamento existiam, mas o feed não os consumia.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  getActiveProfile: vi.fn(),
  getLikesForPosts: vi.fn(),
  getSavedForPosts: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "in", "eq", "not", "order", "limit", "or"]) {
    builder[method] = () => builder;
  }
  builder.then = (
    resolve: (value: { data: unknown; error: null }) => unknown,
  ) => resolve({ data: mocks.rows, error: null });
  return { supabase: { from: () => builder } };
});

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: mocks.getActiveProfile },
}));

vi.mock("@/core/engagement/services/PostEngagementService", () => ({
  PostEngagementService: {
    getLikesForPosts: mocks.getLikesForPosts,
    getSavedForPosts: mocks.getSavedForPosts,
  },
}));

import { getFeed } from "../posts.feed.queries";

const row = (id: string) => ({
  id,
  author_profile_id: "author-1",
  content: `post ${id}`,
  type: "discussao",
  location_id: "loc-1",
  likes_count: 3,
  comments_count: 1,
  created_at: "2026-12-18T10:00:00.000Z",
  updated_at: "2026-12-18T10:00:00.000Z",
});

const params = { location_id: "loc-1", district_filter: true, limit: 20 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [row("p1"), row("p2")];
  mocks.getActiveProfile.mockResolvedValue({ id: "profile-1" });
  mocks.getLikesForPosts.mockResolvedValue(new Set(["p1"]));
  mocks.getSavedForPosts.mockResolvedValue(new Set(["p2"]));
});

describe("getFeed — estado do viewer (is_liked/is_saved)", () => {
  it("marca curtido/salvo do perfil ativo, em lote", async () => {
    const result = await getFeed(params);

    expect(result.posts[0]).toMatchObject({ id: "p1", is_liked: true, is_saved: false });
    expect(result.posts[1]).toMatchObject({ id: "p2", is_liked: false, is_saved: true });
    expect(mocks.getLikesForPosts).toHaveBeenCalledWith(["p1", "p2"], "profile-1");
    expect(mocks.getSavedForPosts).toHaveBeenCalledWith(["p1", "p2"], "profile-1");
  });

  it("viewer explícito manda: não resolve outro perfil por trás", async () => {
    await getFeed({ ...params, viewer_profile_id: "profile-9" });

    expect(mocks.getActiveProfile).not.toHaveBeenCalled();
    expect(mocks.getLikesForPosts).toHaveBeenCalledWith(["p1", "p2"], "profile-9");
  });

  it("anônimo: false explícito, sem consultar engajamento", async () => {
    const result = await getFeed({ ...params, viewer_profile_id: null });

    expect(result.posts.every((p) => p.is_liked === false && p.is_saved === false)).toBe(true);
    expect(mocks.getLikesForPosts).not.toHaveBeenCalled();
    expect(mocks.getSavedForPosts).not.toHaveBeenCalled();
  });

  it("falha ao ler o engajamento não vira 'não curtiu'", async () => {
    mocks.getLikesForPosts.mockRejectedValue(new Error("rls down"));

    await expect(getFeed(params)).rejects.toThrow();
  });
});
