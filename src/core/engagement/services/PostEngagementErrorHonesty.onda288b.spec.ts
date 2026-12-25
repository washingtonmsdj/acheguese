import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { profileService } from "@/core/profiles/services/ProfileService";
import { PostEngagementService } from "./PostEngagementService";

type QueryResult = {
  data: unknown;
  error: { code?: string; message?: string } | null;
};

function createBuilder(result: QueryResult) {
  const builder: Record<string, ReturnType<typeof vi.fn>> & {
    then?: Promise<QueryResult>["then"];
  } = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
  };
  for (const method of ["select", "eq", "in", "order", "range"] as const) {
    builder[method].mockReturnValue(builder);
  }
  builder.then = (onfulfilled, onrejected) =>
    Promise.resolve(result).then(onfulfilled, onrejected);
  return builder;
}

type DbOverride = { db: { from: ReturnType<typeof vi.fn> } };
const service = PostEngagementService as unknown as DbOverride;
const originalDb = service.db;
const DB_ERROR = { code: "57014", message: "db down" };

describe("PostEngagementService leituras — erro ≠ false/vazio (288B)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(profileService, "getRequiredActiveProfile").mockResolvedValue({
      id: "profile-active",
    } as never);
  });

  afterAll(() => {
    service.db = originalDb;
  });

  it("hasLikedPost/hasSavedPost rejeitam em erro; PGRST116 continua false", async () => {
    service.db = { from: vi.fn(() => createBuilder({ data: null, error: DB_ERROR })) };
    await expect(PostEngagementService.hasLikedPost("post-1")).rejects.toMatchObject({
      code: "57014",
    });
    await expect(PostEngagementService.hasSavedPost("post-1")).rejects.toMatchObject({
      code: "57014",
    });

    service.db = {
      from: vi.fn(() =>
        createBuilder({ data: null, error: { code: "PGRST116", message: "no rows" } }),
      ),
    };
    await expect(PostEngagementService.hasLikedPost("post-1")).resolves.toBe(false);
    await expect(PostEngagementService.hasSavedPost("post-1")).resolves.toBe(false);
  });

  it("getLikesForPosts/getSavedForPosts rejeitam em erro; ids vazios são Set vazio", async () => {
    service.db = { from: vi.fn(() => createBuilder({ data: null, error: DB_ERROR })) };
    await expect(PostEngagementService.getLikesForPosts(["post-1"])).rejects.toMatchObject({
      code: "57014",
    });
    await expect(PostEngagementService.getSavedForPosts(["post-1"])).rejects.toMatchObject({
      code: "57014",
    });
    await expect(PostEngagementService.getLikesForPosts([])).resolves.toEqual(new Set());
  });

  it("getSavedPosts rejeita em erro em vez de lista vazia falsa", async () => {
    service.db = { from: vi.fn(() => createBuilder({ data: null, error: DB_ERROR })) };
    await expect(PostEngagementService.getSavedPosts(20, 0)).rejects.toMatchObject({
      code: "57014",
    });

    service.db = { from: vi.fn(() => createBuilder({ data: [], error: null })) };
    await expect(PostEngagementService.getSavedPosts(20, 0)).resolves.toEqual([]);
  });
});
