import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  range: vi.fn(),
  trackError: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));

import {
  getUserLikeActivityQuery,
  getUserPollVoteActivityQuery,
  getUserSaveActivityQuery,
} from "../profile.activity.queries";

const readers = [
  {
    name: "getUserLikeActivityQuery",
    table: "post_likes_new",
    read: () => getUserLikeActivityQuery("profile-1", 0, 19),
  },
  {
    name: "getUserSaveActivityQuery",
    table: "saved_posts_new",
    read: () => getUserSaveActivityQuery("profile-1", 0, 19),
  },
  {
    name: "getUserPollVoteActivityQuery",
    table: "community_poll_votes",
    read: () => getUserPollVoteActivityQuery("user-1", 0, 19),
  },
] as const;

describe("Profile activity: vazio apenas quando confirmado", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: () => ({ range: mocks.range }),
        }),
      }),
    });
  });

  for (const reader of readers) {
    it(`${reader.name}: vazio confirmado mantem []`, async () => {
      mocks.range.mockResolvedValueOnce({ data: [], error: null });

      await expect(reader.read()).resolves.toEqual([]);
      expect(mocks.from).toHaveBeenCalledWith(reader.table);
      expect(mocks.trackError).not.toHaveBeenCalled();
    });

    it(`${reader.name}: dados confirmados passam intactos`, async () => {
      const rows = [{ id: "activity-1" }];
      mocks.range.mockResolvedValueOnce({ data: rows, error: null });

      await expect(reader.read()).resolves.toBe(rows);
    });

    it(`${reader.name}: erro PostgREST propaga sem simular ausencia`, async () => {
      const error = { code: "PGRST301", message: "authorization failure" };
      mocks.range.mockResolvedValueOnce({ data: null, error });

      await expect(reader.read()).rejects.toBe(error);
      expect(mocks.trackError).toHaveBeenCalledWith(
        error,
        expect.objectContaining({
          component: "profile.activity.queries",
          action: reader.name,
        }),
      );
    });

    it(`${reader.name}: erro de transporte nao vira lista vazia`, async () => {
      const error = new Error("activity database unavailable");
      mocks.range.mockRejectedValueOnce(error);

      await expect(reader.read()).rejects.toBe(error);
    });
  }
});
