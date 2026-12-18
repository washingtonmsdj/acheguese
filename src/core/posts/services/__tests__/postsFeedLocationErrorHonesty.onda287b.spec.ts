import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryResult = { data: unknown; error: { message: string; code?: string } | null };

const queue: QueryResult[] = [];

function chainable(result: QueryResult) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "in", "eq", "not", "order", "limit", "or", "lt", "range"]) {
    builder[method] = () => builder;
  }
  builder.then = (
    resolve: (value: QueryResult) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(resolve, reject);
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
  profileService: { getActiveProfile: async () => null },
}));

vi.mock(
  "@/core/location/repositories/createLocationRepository",
  () => ({
    createLocationRepository: () => ({
      findByIds: async () => {
        const result = queue.shift();
        if (!result) throw new Error("unexpected locations query");
        if (result.error) throw result.error;
        return result.data;
      },
      findActiveChildren: async () => {
        const result = queue.shift();
        if (!result) throw new Error("unexpected districts query");
        if (result.error) throw result.error;
        return result.data;
      },
    }),
  }),
);

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { getFeed } from "../posts.feed.queries";
import { PostError } from "../../types";

const CITY = { id: "city-1", type: "city", parent_id: null, status: "active" };
const POST = {
  id: "post-1",
  content: "Olá, bairro",
  created_at: "2026-12-18T00:00:00.000Z",
};

describe("getFeed — erro de localização ≠ feed vazio (onda 287B)", () => {
  beforeEach(() => {
    queue.length = 0;
  });

  it("rejeita quando a expansão de location_ids falha, em vez de feed vazio falso", async () => {
    queue.push({ data: null, error: { message: "locations down", code: "57014" } });

    await expect(getFeed({ location_ids: ["city-1"] })).rejects.toMatchObject({
      name: "PostError",
      code: "57014",
    });
  });

  it("rejeita quando a expansão de distritos da cidade falha, em vez de feed parcial silencioso", async () => {
    queue.push({ data: [CITY], error: null });
    queue.push({ data: null, error: { message: "districts down" } });
    queue.push({ data: [POST], error: null }); // posts: não deve ser alcançado

    await expect(getFeed({ location_id: "city-1" })).rejects.toBeInstanceOf(PostError);
  });

  it("rejeita quando city_filter falha ao buscar distritos", async () => {
    queue.push({ data: null, error: { message: "districts down", code: "PGRST000" } });
    queue.push({ data: [POST], error: null }); // posts: não deve ser alcançado

    await expect(
      getFeed({ location_id: "city-1", city_filter: true }),
    ).rejects.toMatchObject({ name: "PostError", code: "PGRST000" });
  });

  it("preserva vazio legítimo: localizações resolvem e não há posts", async () => {
    queue.push({ data: [CITY], error: null });
    queue.push({ data: [], error: null }); // distritos
    queue.push({ data: [], error: null }); // posts

    await expect(getFeed({ location_id: "city-1" })).resolves.toEqual({
      posts: [],
      nextCursor: undefined,
      hasMore: false,
    });
  });

  it("preserva caminho feliz com posts", async () => {
    queue.push({ data: [CITY], error: null });
    queue.push({ data: [{ id: "district-1" }], error: null });
    queue.push({ data: [POST], error: null });

    const result = await getFeed({ location_id: "city-1", limit: 20 });
    expect(result.posts).toHaveLength(1);
    expect(result.hasMore).toBe(false);
  });
});
