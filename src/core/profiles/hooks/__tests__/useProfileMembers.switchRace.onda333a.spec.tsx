import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useProfileMembers } from "../useProfileMembers";
import { ProfileMembersService } from "../../services/multi-profile";
import type { ProfileMember } from "../../services/multi-profile/types";

vi.mock("../../services/multi-profile", () => ({
  ProfileMembersService: {
    getProfileMembersResult: vi.fn(),
    addMember: vi.fn(),
    inviteMemberByEmail: vi.fn(),
    removeMember: vi.fn(),
    updateMemberRole: vi.fn(),
  },
}));

const getMembers = vi.mocked(ProfileMembersService.getProfileMembersResult);

function member(profileId: string, userId: string): ProfileMember {
  return {
    id: `${profileId}-${userId}`,
    profile_id: profileId,
    user_id: userId,
    role: "owner",
    joined_at: "2026-01-01T00:00:00.000Z",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type MembersResult = Awaited<ReturnType<typeof getMembers>>;

describe("useProfileMembers — troca de empresa (onda333a)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("nasce carregando, sem lista vazia falsa antes da primeira leitura", async () => {
    const pending = deferred<MembersResult>();
    getMembers.mockReturnValue(pending.promise);

    const { result } = renderHook(() => useProfileMembers("empresa-a"));

    expect(result.current.loading).toBe(true);
    expect(result.current.members).toEqual([]);
    expect(result.current.error).toBeNull();

    await act(async () => {
      pending.resolve({ success: true, data: [member("empresa-a", "dono-a")] });
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.members.map((m) => m.user_id)).toEqual(["dono-a"]);
  });

  it("resposta lenta da empresa A não sobrescreve a equipe da B", async () => {
    const slowA = deferred<MembersResult>();
    const fastB = deferred<MembersResult>();
    getMembers.mockImplementation((profileId: string) =>
      profileId === "empresa-a" ? slowA.promise : fastB.promise,
    );

    const { result, rerender } = renderHook(
      ({ profileId }) => useProfileMembers(profileId),
      { initialProps: { profileId: "empresa-a" } },
    );
    rerender({ profileId: "empresa-b" });

    // B resolve primeiro; A (lenta) resolve depois, fora de ordem.
    await act(async () => {
      fastB.resolve({ success: true, data: [member("empresa-b", "dono-b")] });
    });
    expect(result.current.members.map((m) => m.user_id)).toEqual(["dono-b"]);

    await act(async () => {
      slowA.resolve({ success: true, data: [member("empresa-a", "dono-a")] });
    });
    expect(result.current.members.map((m) => m.user_id)).toEqual(["dono-b"]);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("erro tardio da empresa A não apaga a equipe já provada da B", async () => {
    const slowA = deferred<MembersResult>();
    const fastB = deferred<MembersResult>();
    getMembers.mockImplementation((profileId: string) =>
      profileId === "empresa-a" ? slowA.promise : fastB.promise,
    );

    const { result, rerender } = renderHook(
      ({ profileId }) => useProfileMembers(profileId),
      { initialProps: { profileId: "empresa-a" } },
    );
    rerender({ profileId: "empresa-b" });

    await act(async () => {
      fastB.resolve({ success: true, data: [member("empresa-b", "dono-b")] });
    });
    await act(async () => {
      slowA.resolve({ success: false, error: "falha na A" });
    });

    expect(result.current.members.map((m) => m.user_id)).toEqual(["dono-b"]);
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("sem troca, erro da leitura atual continua erro (não vira vazio)", async () => {
    getMembers.mockResolvedValue({ success: false, error: "indisponível" });

    const { result } = renderHook(() => useProfileMembers("empresa-a"));
    await act(async () => {});

    expect(result.current.loading).toBe(false);
    expect(result.current.members).toEqual([]);
    expect(result.current.error).not.toBeNull();
  });
});
