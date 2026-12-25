import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getFeed = vi.fn();

vi.mock("@/core/posts/services", () => ({
  postService: { getFeed: (...args: unknown[]) => getFeed(...args) },
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "profile-1" } }),
}));

vi.mock("@/core/location/hooks/useModuleTerritoryFilter", () => ({
  useModuleTerritoryFilter: () => ({
    territoryFilter: { scope: "none" },
  }),
}));

vi.mock("@/core/location/hooks/useTerritoryFilter", () => ({
  isTerritoryFilterReady: (filter: { scope: string }) =>
    filter.scope !== "none",
  territoryFilterKey: (filter: { scope: string; location_id?: string }) =>
    filter.scope === "location" ? `loc:${filter.location_id}` : "none",
}));

import { useCommunityFeedSimple } from "./useCommunityFeed";

const territoryFilter = {
  scope: "location",
  location_id: "loc-1",
} as const;

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

function pageOf(limit: number) {
  return {
    posts: Array.from({ length: limit }, (_, index) => ({
      id: `post-${index}`,
    })),
    hasMore: false,
    nextCursor: undefined,
  };
}

describe("useCommunityFeedSimple — limit faz parte da identidade da lista", () => {
  beforeEach(() => {
    getFeed.mockReset();
    getFeed.mockImplementation(async (params: { limit: number }) =>
      pageOf(params.limit),
    );
  });

  it("limites diferentes no mesmo território não compartilham cache", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = wrapperFor(client);

    const preview = renderHook(
      () =>
        useCommunityFeedSimple({
          locationScope: "neighborhood",
          territoryFilter,
          limit: 6,
        }),
      { wrapper },
    );
    await waitFor(() => expect(preview.result.current.posts).toHaveLength(6));

    const full = renderHook(
      () =>
        useCommunityFeedSimple({
          locationScope: "neighborhood",
          territoryFilter,
          limit: 20,
        }),
      { wrapper },
    );
    await waitFor(() => expect(full.result.current.posts).toHaveLength(20));

    expect(getFeed).toHaveBeenCalledTimes(2);
    expect(getFeed.mock.calls.map(([params]) => params.limit)).toEqual([
      6, 20,
    ]);
  });

  it("mesmo limite efetivo compartilha cache (normalização igual à do getFeed)", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = wrapperFor(client);

    const first = renderHook(
      () =>
        useCommunityFeedSimple({
          locationScope: "neighborhood",
          territoryFilter,
          limit: 999,
        }),
      { wrapper },
    );
    await waitFor(() => expect(first.result.current.posts).toHaveLength(50));

    const second = renderHook(
      () =>
        useCommunityFeedSimple({
          locationScope: "neighborhood",
          territoryFilter,
          limit: 50,
        }),
      { wrapper },
    );
    await waitFor(() => expect(second.result.current.posts).toHaveLength(50));

    expect(getFeed).toHaveBeenCalledTimes(1);
    expect(getFeed.mock.calls[0][0].limit).toBe(50);
  });
});
