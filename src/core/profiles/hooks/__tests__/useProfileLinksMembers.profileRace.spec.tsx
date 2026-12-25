import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProfileLinks: vi.fn(),
  getProfileMembersResult: vi.fn(),
}));

vi.mock("../../services/multi-profile", () => ({
  ProfileLinksService: { getProfileLinks: mocks.getProfileLinks },
  ProfileMembersService: {
    getProfileMembersResult: mocks.getProfileMembersResult,
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn() },
}));

import { useProfileLinks } from "../useProfileLinks";
import { useProfileMembers } from "../useProfileMembers";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { resolve, reject, promise };
}

describe("profile links/members identity isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("never shows the previous profile's links after switching profiles, even if its read resolves last", async () => {
    const profileA = deferred<Array<{ id: string }>>();
    const profileB = deferred<Array<{ id: string }>>();
    mocks.getProfileLinks.mockImplementation((profileId: string) =>
      profileId === "profile-a" ? profileA.promise : profileB.promise,
    );

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string }) => useProfileLinks(profileId),
      { initialProps: { profileId: "profile-a" } },
    );
    await act(async () => {
      profileA.resolve([{ id: "link-a" }]);
      await profileA.promise;
    });
    await waitFor(() => expect(result.current.links).toHaveLength(1));

    rerender({ profileId: "profile-b" });
    // A troca de perfil não pode expor (nem deixar operar) os vínculos de A.
    expect(result.current.links).toEqual([]);
    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBeNull();

    await act(async () => {
      profileB.resolve([{ id: "link-b" }]);
      await profileB.promise;
    });
    await waitFor(() =>
      expect(result.current.links.map((link) => link.id)).toEqual(["link-b"]),
    );
  });

  it("discards a late members read from the previous profile instead of granting its access view to the new one", async () => {
    const profileA = deferred<{ success: boolean; data: Array<{ id: string; user_id: string; role: string }> }>();
    const profileB = deferred<{ success: boolean; data: Array<{ id: string; user_id: string; role: string }> }>();
    mocks.getProfileMembersResult.mockImplementation((profileId: string) =>
      profileId === "profile-a" ? profileA.promise : profileB.promise,
    );

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string }) => useProfileMembers(profileId),
      { initialProps: { profileId: "profile-a" } },
    );

    rerender({ profileId: "profile-b" });
    expect(result.current.members).toEqual([]);
    expect(result.current.loading).toBe(true);

    await act(async () => {
      profileB.resolve({
        success: true,
        data: [{ id: "member-b", user_id: "user-b", role: "member" }],
      });
      await profileB.promise;
    });
    await waitFor(() =>
      expect(result.current.members.map((member) => member.id)).toEqual([
        "member-b",
      ]),
    );

    // Leitura tardia de A (onde o usuário é owner) não pode sobrescrever B.
    await act(async () => {
      profileA.resolve({
        success: true,
        data: [{ id: "member-a", user_id: "user-a", role: "owner" }],
      });
      await profileA.promise;
    });
    expect(result.current.members.map((member) => member.id)).toEqual([
      "member-b",
    ]);
    expect(result.current.error).toBeNull();
  });

  it("keeps a failed read as an error for that profile only, not as an empty list for the next", async () => {
    mocks.getProfileLinks.mockImplementation((profileId: string) =>
      profileId === "profile-a"
        ? Promise.reject(new Error("offline"))
        : Promise.resolve([]),
    );

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string }) => useProfileLinks(profileId),
      { initialProps: { profileId: "profile-a" } },
    );
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.links).toEqual([]);

    rerender({ profileId: "profile-b" });
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.links).toEqual([]);
    expect(result.current.error).toBeNull();
  });
});
