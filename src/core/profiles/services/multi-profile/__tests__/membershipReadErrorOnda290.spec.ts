import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) b[m] = vi.fn(() => b);
      b.maybeSingle = vi.fn(async () => state.result);
      return b;
    }),
    rpc: vi.fn(async () => state.result),
  },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => ({ id: "user-1" })) },
}));
vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: {},
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { ProfileMembersService } from "../profileMembersService";
import {
  getProfileMembersQuery,
  isProfileOwnerQuery,
} from "../../profile.membership.queries";

describe("membership: erro de leitura ≠ vazio/não-owner (onda 290A)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
  });

  it("getProfileMembers propaga falha em vez de []", async () => {
    state.result = { data: null, error: { message: "boom", code: "XX000" } };
    await expect(ProfileMembersService.getProfileMembers("profile-1")).rejects.toThrow(
      /membros/i,
    );
  });

  it("getProfileMembers retorna [] somente para leitura válida sem membros", async () => {
    await expect(ProfileMembersService.getProfileMembers("profile-1")).resolves.toEqual([]);
  });

  it("adapter getProfileMembersQuery propaga a falha", async () => {
    state.result = { data: null, error: { message: "boom", code: "XX000" } };
    await expect(getProfileMembersQuery("profile-1")).rejects.toThrow(/membros/i);
  });

  it("getActiveRole propaga falha em vez de null (sem membership)", async () => {
    state.result = { data: null, error: { message: "boom", code: "XX000" } };
    await expect(
      ProfileMembersService.getActiveRole("profile-1", "user-1"),
    ).rejects.toThrow(/função/i);
  });

  it("getActiveRole retorna null somente sem membership ativa", async () => {
    state.result = { data: null, error: null };
    await expect(
      ProfileMembersService.getActiveRole("profile-1", "user-1"),
    ).resolves.toBeNull();
  });

  it("isOwner/isManager propagam falha em vez de afirmar false", async () => {
    state.result = { data: null, error: { message: "boom", code: "XX000" } };
    await expect(ProfileMembersService.isOwner("profile-1", "user-1")).rejects.toThrow();
    await expect(ProfileMembersService.isManager("profile-1", "user-1")).rejects.toThrow();
    await expect(isProfileOwnerQuery("profile-1", "user-1")).rejects.toThrow();
  });

  it("isOwner confirma owner ativo e nega member sem erro", async () => {
    state.result = { data: { role: "owner" }, error: null };
    await expect(ProfileMembersService.isOwner("profile-1", "user-1")).resolves.toBe(true);
    state.result = { data: { role: "member" }, error: null };
    await expect(ProfileMembersService.isOwner("profile-1", "user-1")).resolves.toBe(false);
    await expect(ProfileMembersService.isManager("profile-1", "user-1")).resolves.toBe(false);
  });
});
