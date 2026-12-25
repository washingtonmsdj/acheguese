import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getActiveProfile: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: mocks.getActiveProfile },
}));
vi.mock("@/core/engagement", () => ({
  PostEngagementService: { getSavedPosts: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { getPostUserInteractions } from "./posts.user.queries";

type Result = { data: { id: string } | null; error: { message: string; code?: string } | null };

function table(result: Result) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: () => Promise.resolve(result),
  };
  return builder;
}

function setup(like: Result, saved: Result) {
  mocks.from.mockImplementation((name: string) =>
    table(name === "post_likes_new" ? like : saved),
  );
}

describe("getPostUserInteractions (onda 327B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getActiveProfile.mockResolvedValue({ id: "profile-1" });
  });

  it("devolve o estado real quando as leituras funcionam", async () => {
    setup({ data: { id: "like-1" }, error: null }, { data: null, error: null });
    await expect(getPostUserInteractions("post-1", "user-1")).resolves.toEqual({
      isLiked: true,
      isSaved: false,
      hasConfirmed: false,
    });
  });

  it("erro na leitura da curtida não vira 'não curtiu'", async () => {
    setup(
      { data: null, error: { message: "rls denied", code: "42501" } },
      { data: { id: "saved-1" }, error: null },
    );
    await expect(getPostUserInteractions("post-1", "user-1")).rejects.toThrow(
      "rls denied",
    );
  });

  it("erro na leitura do salvo não vira 'não salvou'", async () => {
    setup(
      { data: { id: "like-1" }, error: null },
      { data: null, error: { message: "network down", code: "FETCH_ERROR" } },
    );
    await expect(getPostUserInteractions("post-1", "user-1")).rejects.toThrow(
      "network down",
    );
  });

  it("falha inesperada propaga em vez de inventar tudo false", async () => {
    mocks.getActiveProfile.mockRejectedValue(new Error("profile lookup failed"));
    await expect(getPostUserInteractions("post-1", "user-1")).rejects.toThrow(
      "profile lookup failed",
    );
  });
});
