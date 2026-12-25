import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();
const state = vi.hoisted(() => ({
  activeProfile: null as Record<string, unknown> | null,
  allProfiles: [] as Array<Record<string, unknown>>,
  territoryLabel: null as string | null,
  username: "",
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1", email: "a@b.c" } }),
}));
vi.mock("@/core/profiles/contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => ({
    activeProfile: state.activeProfile,
    allProfiles: state.allProfiles,
    switchProfile: vi.fn(),
  }),
}));
vi.mock("@/core/routing/hooks/useAppUrls", () => ({
  useAppUrls: () => ({
    profile: { addresses: "/conta/enderecos", notifications: "/conta/avisos" },
    business: { create: "/empresas/criar" },
  }),
}));
vi.mock("../useContaWorkspace", () => ({
  useContaWorkspace: () => ({
    profile: state.activeProfile,
    context: null,
    identity: {
      username: state.username,
      territoryLabel: state.territoryLabel,
      permissions: [],
    },
    account: null,
    stats: null,
    operations: null,
    roles: [],
    businessModules: [{ id: "biz-1" }],
    loading: false,
    error: null,
    activeRide: null,
    hasActiveRide: false,
    verificationStatus: "not_requested",
    verificationRejectionReason: null,
    notifications: { unread: 0 },
    favorites: null,
    handleAvatarChange: vi.fn(),
    refreshWorkspace: vi.fn(),
  }),
}));

import { useProfileHub } from "../useProfileHub";

const business = {
  id: "business-1",
  user_id: "user-1",
  profile_type: "business",
  display_name: "Empresa",
  handle: "empresa",
  location_id: "loc-business",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};
const personal = {
  id: "personal-1",
  user_id: "user-1",
  profile_type: "personal",
  display_name: "Pessoa",
  handle: "",
  location_id: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("useProfileHub nextActions (onda 295A)", () => {
  beforeEach(() => {
    navigate.mockClear();
    state.activeProfile = business;
    state.allProfiles = [personal, business];
    state.territoryLabel = "Pituba, Salvador";
    state.username = "empresa";
  });

  it("empresa ativa completa não mascara pendências do perfil pessoal", () => {
    const { result } = renderHook(() => useProfileHub());
    const titles = result.current.nextActions.map((a) => a.title);
    expect(titles).toContain("Definir residência ou território");
    expect(titles).toContain("Completar identidade pública");

    result.current.nextActions
      .find((a) => a.title === "Completar identidade pública")
      ?.onClick();
    expect(navigate).toHaveBeenCalledWith("/conta/editar/personal-1");
  });

  it("empresa ativa incompleta não inventa pendência de pessoa completa", () => {
    state.activeProfile = { ...business, handle: "", location_id: null };
    state.allProfiles = [
      { ...personal, handle: "pessoa", location_id: "loc-personal" },
      state.activeProfile,
    ];
    state.territoryLabel = null;
    state.username = "";

    const { result } = renderHook(() => useProfileHub());
    const titles = result.current.nextActions.map((a) => a.title);
    expect(titles).not.toContain("Definir residência ou território");
    expect(titles).not.toContain("Completar identidade pública");
  });

  it("sem perfil pessoal conhecido, não edita a empresa como se fosse a pessoa", () => {
    state.activeProfile = { ...business, handle: "", location_id: null };
    state.allProfiles = [state.activeProfile];
    state.territoryLabel = null;
    state.username = "";

    const { result } = renderHook(() => useProfileHub());
    const titles = result.current.nextActions.map((a) => a.title);
    expect(titles).not.toContain("Completar identidade pública");
    expect(titles).not.toContain("Definir residência ou território");
  });
});
