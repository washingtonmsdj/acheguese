import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  results: [] as Array<{ data: unknown; error: unknown }>,
  fromCalls: [] as string[],
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: async () => null },
}));

vi.mock(
  "@/core/location/repositories/createLocationRepository",
  () => ({
    createLocationRepository: () => ({
      findByIds: async () => {
        mocks.fromCalls.push("locations");
        const result = mocks.results.shift() ?? { data: [], error: null };
        if (result.error) throw result.error;
        return (result.data as Array<Record<string, unknown>>).map((row) => ({
          status: "active",
          ...row,
        }));
      },
      findActiveChildren: async () => {
        mocks.fromCalls.push("locations");
        const result = mocks.results.shift() ?? { data: [], error: null };
        if (result.error) throw result.error;
        return result.data;
      },
    }),
  }),
);

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      mocks.fromCalls.push(table);
      const result = mocks.results.shift() ?? { data: [], error: null };
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "in", "eq", "or", "not", "order", "limit", "lt"]) {
        builder[method] = () => builder;
      }
      builder.then = (resolve: (value: typeof result) => unknown) =>
        Promise.resolve(result).then(resolve);
      return builder;
    },
  },
}));

import { getFeed } from "../posts.feed.queries";
import { PostError } from "../../types";

const dbError = { message: "locations unavailable", code: "XX000" };

describe("getFeed location resolution errors", () => {
  beforeEach(() => {
    mocks.results = [];
    mocks.fromCalls = [];
  });

  it("propagates a location lookup error instead of returning an empty feed", async () => {
    mocks.results = [{ data: null, error: dbError }];

    await expect(getFeed({ location_ids: ["city-1"] })).rejects.toBeInstanceOf(
      PostError,
    );
    expect(mocks.fromCalls).toEqual(["locations"]);
  });

  it("propagates a district expansion error instead of returning a partial feed", async () => {
    mocks.results = [
      {
        data: [{ id: "city-1", type: "city", parent_id: null }],
        error: null,
      },
      { data: null, error: dbError },
    ];

    await expect(getFeed({ location_ids: ["city-1"] })).rejects.toMatchObject({
      code: "XX000",
    });
    expect(mocks.fromCalls).toEqual(["locations", "locations"]);
  });

  it("propagates a city_filter district error instead of returning a partial feed", async () => {
    mocks.results = [{ data: null, error: dbError }];

    await expect(
      getFeed({ location_id: "city-1", city_filter: true }),
    ).rejects.toBeInstanceOf(PostError);
    expect(mocks.fromCalls).toEqual(["locations"]);
  });

  it("keeps a successful empty location lookup as an empty feed", async () => {
    mocks.results = [{ data: [], error: null }];

    await expect(getFeed({ location_ids: ["missing"] })).resolves.toEqual({
      posts: [],
      hasMore: false,
    });
  });

  it("keeps a successful feed query with no posts as an empty feed", async () => {
    mocks.results = [
      {
        data: [{ id: "district-1", type: "district", parent_id: "city-1" }],
        error: null,
      },
      { data: [], error: null },
    ];

    await expect(getFeed({ location_ids: ["district-1"] })).resolves.toEqual({
      posts: [],
      hasMore: false,
    });
    expect(mocks.fromCalls).toEqual(["locations", "posts"]);
  });
});
