import type { PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePostById } from "./usePostById";

const mocks = vi.hoisted(() => ({
  activeProfile: null as { id: string; userId: string } | null,
  getPostUserInteractions: vi.fn(),
}));

vi.mock("@/core/location/hooks/useTerritoryFilter", () => ({
  isTerritoryFilterReady: (filter: { scope: string }) =>
    filter.scope !== "none",
  territoryFilterKey: (filter: { scope: string; location_id?: string }) =>
    filter.scope === "location" ? `loc:${filter.location_id}` : "none",
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: mocks.activeProfile }),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    // Fonte não-reativa: mesmo que ela ainda aponte para o perfil anterior,
    // o detalhe tem de seguir o viewer da sessão (chave da query).
    getActiveProfile: vi.fn(async () => ({ user_id: "user-a" })),
    getProfilesSummary: vi.fn(async () => [
      { displayName: "Autora", avatarUrl: null, verified: false },
    ]),
  },
}));

vi.mock("@/core/posts/services", () => ({
  postService: {
    getPublicPostById: vi.fn(async () => ({
      id: "post-1",
      author_profile_id: "author-1",
      type: "discussao",
      content: "Conteudo do post",
      images: [],
      tags: [],
      created_at: "2026-12-18T00:00:00.000Z",
      likes_count: 3,
      comments_count: 1,
    })),
    getPostUserInteractions: mocks.getPostUserInteractions,
    getPollByPostId: vi.fn(async () => null),
  },
}));

const FILTER = { scope: "location" as const, location_id: "location-1" };

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("usePostById — estado do viewer não vaza entre perfis", () => {
  beforeEach(() => {
    mocks.activeProfile = { id: "profile-a", userId: "user-a" };
    mocks.getPostUserInteractions.mockReset();
    mocks.getPostUserInteractions.mockImplementation(
      async (_postId: string, userId: string) => ({
        isLiked: userId === "user-a",
        isSaved: userId === "user-a",
        hasConfirmed: false,
      }),
    );
  });

  it("trocar de perfil refaz a leitura com o estado do novo viewer", async () => {
    const { result, rerender } = renderHook(
      () => usePostById("post-1", FILTER),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.data?.is_liked).toBe(true));
    expect(result.current.data?.is_saved).toBe(true);

    mocks.activeProfile = { id: "profile-b", userId: "user-b" };
    rerender();

    await waitFor(() => expect(result.current.data?.is_liked).toBe(false));
    expect(result.current.data?.is_saved).toBe(false);
    expect(mocks.getPostUserInteractions).toHaveBeenCalledWith(
      "post-1",
      "user-b",
      "discussao",
    );
  });

  it("logout (sem perfil) não mantém curtida/salvamento do perfil anterior", async () => {
    const { result, rerender } = renderHook(
      () => usePostById("post-1", FILTER),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.data?.is_liked).toBe(true));

    mocks.activeProfile = null;
    rerender();

    await waitFor(() => expect(result.current.data?.is_liked).toBe(false));
    expect(result.current.data?.is_saved).toBe(false);
  });
});
