import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
};

const queue: Array<QueryResult | Error> = [];
const profileMocks = vi.hoisted(() => ({
  getActiveProfile: vi.fn(),
  getProfilesByIds: vi.fn(),
  getProfileContext: vi.fn(),
  getRequiredActiveProfile: vi.fn(),
}));
const engagementMocks = vi.hoisted(() => ({ getSavedPosts: vi.fn() }));
const resolverMocks = vi.hoisted(() => ({
  resolveCityToLocationIds: vi.fn(),
  resolveNeighborhoodInCity: vi.fn(),
}));

function chainable(result: QueryResult | Error) {
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select", "eq", "in", "or", "not", "ilike", "gte", "lte", "lt",
    "order", "limit", "range",
  ]) {
    builder[method] = () => builder;
  }
  const settle = () =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  builder.single = settle;
  builder.maybeSingle = settle;
  builder.then = (
    resolve: (value: QueryResult) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => settle().then(resolve, reject);
  return builder;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const result = queue.shift();
      if (!result) throw new Error("unexpected supabase query");
      return chainable(result);
    },
  },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: profileMocks,
}));
vi.mock("@/core/engagement", () => ({
  PostEngagementService: engagementMocks,
}));
vi.mock("@/core/location/helpers/territorialResolver", () => resolverMocks);
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { getPostAuthorId, getPostBasicInfo } from "../posts.queries";
import {
  canUserCreatePost,
  canUserDeletePost,
  canUserEditPost,
  getPostUserInteractions,
  getSavedPosts,
  validatePostOwnership,
} from "../posts.user.queries";
import {
  getPostsCreatedInPeriod,
  getPostsWithImages,
} from "../posts.media.queries";
import { PostError } from "../../types";

const DB_ERROR = { message: "db down", code: "57014" };

beforeEach(() => {
  queue.length = 0;
  vi.clearAllMocks();
  profileMocks.getActiveProfile.mockResolvedValue({ id: "profile-1" });
});

describe("getPostBasicInfo/getPostAuthorId — erro ≠ inexistente (288B)", () => {
  it("rejeita em erro do banco em vez de null", async () => {
    queue.push({ data: null, error: DB_ERROR });
    await expect(getPostBasicInfo("post-1")).rejects.toMatchObject({
      name: "PostError",
      code: "57014",
    });
  });

  it("rejeita em falha lançada (rede) em vez de null", async () => {
    queue.push(new Error("network down"));
    await expect(getPostAuthorId("post-1")).rejects.toBeInstanceOf(PostError);
  });

  it("preserva null legítimo: PGRST116 = não encontrado", async () => {
    queue.push({ data: null, error: { message: "no rows", code: "PGRST116" } });
    await expect(getPostBasicInfo("post-x")).resolves.toBeNull();
  });

  it("preserva caminho feliz", async () => {
    queue.push({
      data: { author_profile_id: "profile-9", content: "oi" },
      error: null,
    });
    await expect(getPostAuthorId("post-1")).resolves.toBe("profile-9");
  });
});

describe("getPostUserInteractions — erro ≠ não-curtido/não-salvo (288B)", () => {
  it("rejeita quando a leitura de like falha", async () => {
    queue.push({ data: null, error: DB_ERROR });
    queue.push({ data: null, error: null });
    await expect(getPostUserInteractions("post-1", "user-1")).rejects.toMatchObject({
      name: "PostError",
      code: "57014",
    });
  });

  it("rejeita quando a leitura de salvos falha", async () => {
    queue.push({ data: { id: "like-1" }, error: null });
    queue.push({ data: null, error: DB_ERROR });
    await expect(getPostUserInteractions("post-1", "user-1")).rejects.toBeInstanceOf(
      PostError,
    );
  });

  it("rejeita quando o perfil ativo falha ao resolver", async () => {
    profileMocks.getActiveProfile.mockRejectedValue(new Error("rpc down"));
    await expect(getPostUserInteractions("post-1", "user-1")).rejects.toBeInstanceOf(
      PostError,
    );
  });

  it("preserva false legítimo sem perfil ativo e caminho feliz", async () => {
    profileMocks.getActiveProfile.mockResolvedValue(null);
    await expect(getPostUserInteractions("post-1", "user-1")).resolves.toEqual({
      isLiked: false,
      isSaved: false,
      hasConfirmed: false,
    });

    profileMocks.getActiveProfile.mockResolvedValue({ id: "profile-1" });
    queue.push({ data: { id: "like-1" }, error: null });
    queue.push({ data: null, error: null });
    await expect(getPostUserInteractions("post-1", "user-1")).resolves.toEqual({
      isLiked: true,
      isSaved: false,
      hasConfirmed: false,
    });
  });
});

describe("ownership/permissões — erro ≠ negado (288B)", () => {
  it("validatePostOwnership rejeita em erro do banco", async () => {
    queue.push({ data: null, error: DB_ERROR });
    await expect(validatePostOwnership("post-1", "user-1")).rejects.toMatchObject({
      code: "57014",
    });
  });

  it("validatePostOwnership preserva false legítimo (inexistente/dono outro)", async () => {
    queue.push({ data: null, error: null });
    await expect(validatePostOwnership("post-x", "user-1")).resolves.toBe(false);

    queue.push({ data: { author_profile_id: "profile-9" }, error: null });
    profileMocks.getProfilesByIds.mockResolvedValue([{ user_id: "user-2" }]);
    await expect(validatePostOwnership("post-1", "user-1")).resolves.toBe(false);

    queue.push({ data: { author_profile_id: "profile-9" }, error: null });
    profileMocks.getProfilesByIds.mockResolvedValue([{ user_id: "user-1" }]);
    await expect(validatePostOwnership("post-1", "user-1")).resolves.toBe(true);
  });

  it("canUserCreatePost rejeita em falha de contexto; false só negado/ausente", async () => {
    profileMocks.getProfileContext.mockRejectedValue(new Error("context down"));
    await expect(canUserCreatePost("user-1")).rejects.toBeInstanceOf(PostError);

    profileMocks.getProfileContext.mockResolvedValue(null);
    await expect(canUserCreatePost("user-1")).resolves.toBe(false);

    profileMocks.getProfileContext.mockResolvedValue({
      permissions: { canPost: true },
    });
    await expect(canUserCreatePost("user-1")).resolves.toBe(true);
  });

  it("canUserEditPost/canUserDeletePost propagam erro em vez de false", async () => {
    profileMocks.getProfileContext.mockRejectedValue(new Error("context down"));
    await expect(canUserEditPost("post-1", "user-1")).rejects.toBeInstanceOf(PostError);
    await expect(canUserDeletePost("post-1", "user-1")).rejects.toBeInstanceOf(PostError);
  });
});

describe("media queries — erro ≠ 0/[] (288B)", () => {
  const start = new Date("2026-12-01T00:00:00Z");
  const end = new Date("2026-12-08T00:00:00Z");

  it("getPostsCreatedInPeriod rejeita em erro; zero legítimo preservado", async () => {
    queue.push({ data: null, error: DB_ERROR, count: null });
    await expect(getPostsCreatedInPeriod(start, end)).rejects.toMatchObject({
      code: "57014",
    });

    queue.push({ data: null, error: null, count: 0 });
    await expect(getPostsCreatedInPeriod(start, end)).resolves.toBe(0);
  });

  it("getPostsWithImages rejeita em erro; vazio e cidade não resolvida são []", async () => {
    queue.push({ data: null, error: DB_ERROR });
    await expect(getPostsWithImages({ locationId: "loc-1" })).rejects.toMatchObject({
      code: "57014",
    });

    queue.push({ data: [], error: null });
    await expect(getPostsWithImages({ locationId: "loc-1" })).resolves.toEqual([]);

    // query e montada (nao executada) antes do retorno [] legitimo
    queue.push({ data: [], error: null });
    resolverMocks.resolveCityToLocationIds.mockResolvedValue(null);
    await expect(
      getPostsWithImages({ city: "Cidade", state: "BA" }),
    ).resolves.toEqual([]);
  });
});

describe("getSavedPosts — falha do engagement não vira lista vazia (288B)", () => {
  it("rejeita quando a leitura de salvos falha", async () => {
    engagementMocks.getSavedPosts.mockRejectedValue(new Error("saved down"));
    await expect(getSavedPosts()).rejects.toBeInstanceOf(PostError);
  });

  it("preserva vazio legítimo", async () => {
    engagementMocks.getSavedPosts.mockResolvedValue([]);
    await expect(getSavedPosts()).resolves.toEqual([]);
  });
});
