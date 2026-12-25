import { beforeEach, describe, expect, it, vi } from "vitest";

const eqCalls: Array<[string, unknown]> = [];
let rows: unknown[] = [];
let activeProfile: { id: string } | null = null;
let profileError: Error | null = null;

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = (column: string, value: unknown) => {
        eqCalls.push([column, value]);
        return builder;
      };
      builder.order = () => builder;
      builder.limit = () => Promise.resolve({ data: rows, error: null });
      return builder;
    },
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getActiveProfile: () =>
      profileError ? Promise.reject(profileError) : Promise.resolve(activeProfile),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { getCommentsByPost } from "./comments.queries";

const VIEWER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NIL_UUID = "00000000-0000-0000-0000-000000000000";

function row(id: string, likerIds: string[]) {
  return {
    id,
    post_id: "post-1",
    author_profile_id: OTHER,
    content: `comentario ${id}`,
    parent_id: null,
    likes_count: likerIds.length,
    created_at: "2026-12-18T10:00:00.000Z",
    updated_at: "2026-12-18T10:00:00.000Z",
    profile: { id: OTHER, name: "Outra", avatar_url: null, verified: false },
    viewer_likes: likerIds.map((liker_profile_id) => ({ liker_profile_id })),
  };
}

beforeEach(() => {
  eqCalls.length = 0;
  rows = [];
  activeProfile = { id: VIEWER };
  profileError = null;
});

describe("getCommentsByPost is_liked é do viewer, não de qualquer curtidora", () => {
  it("curtida só de outra pessoa não acende is_liked do viewer", async () => {
    rows = [row("c1", [OTHER])];
    const { comments: [comment] } = await getCommentsByPost("post-1");
    expect(comment.is_liked).toBe(false);
    expect(comment.likes_count).toBe(1);
  });

  it("curtida do próprio viewer acende is_liked", async () => {
    rows = [row("c1", [OTHER, VIEWER])];
    const { comments: [comment] } = await getCommentsByPost("post-1");
    expect(comment.is_liked).toBe(true);
  });

  it("filtra o embed viewer_likes pelo perfil ativo (não baixa todas as curtidoras)", async () => {
    rows = [row("c1", [VIEWER])];
    await getCommentsByPost("post-1");
    expect(eqCalls).toContainEqual(["viewer_likes.liker_profile_id", VIEWER]);
  });

  it("sem perfil ativo: is_liked fail-closed e embed filtrado por uuid nulo", async () => {
    activeProfile = null;
    rows = [row("c1", [OTHER])];
    const { comments: [comment] } = await getCommentsByPost("post-1");
    expect(comment.is_liked).toBe(false);
    expect(eqCalls).toContainEqual(["viewer_likes.liker_profile_id", NIL_UUID]);
  });

  it("falha ao resolver o perfil não derruba os comentários nem inventa curtida", async () => {
    profileError = new Error("rpc fora do ar");
    rows = [row("c1", [VIEWER])];
    const { comments: [comment] } = await getCommentsByPost("post-1");
    expect(comment.content).toBe("comentario c1");
    expect(comment.is_liked).toBe(false);
  });
});
