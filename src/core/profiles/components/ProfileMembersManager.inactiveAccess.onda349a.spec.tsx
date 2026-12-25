import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  members: [] as Array<Record<string, unknown>>,
}));

vi.mock("../hooks/useProfileMembers", () => ({
  useProfileMembers: () => ({
    members: state.members,
    loading: false,
    error: null,
    inviteMemberByEmail: vi.fn(),
    removeMember: vi.fn(),
    updateRole: vi.fn(),
    refetch: vi.fn(),
  }),
}));

vi.mock("../services/multi-profile", () => ({
  MultiProfileService: { transferOwnership: vi.fn() },
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: vi.fn().mockResolvedValue(true),
    ConfirmDialog: () => null,
  }),
}));

import { ProfileMembersManager } from "./ProfileMembersManager";

const base = {
  joined_at: "2026-01-01T12:00:00.000Z",
};

describe("ProfileMembersManager — acesso inativo (onda349a)", () => {
  it("membro com is_active=false e declarado inativo e nao ganha controles nem transferencia", () => {
    state.members = [
      { ...base, id: "m-owner", user_id: "user-1", role: "owner", display_name: "Dona", email: "dona@exemplo.com", is_active: true },
      { ...base, id: "m-inactive", user_id: "user-2", role: "admin", display_name: "Gestora inativa", email: "inativa@exemplo.com", is_active: false },
      { ...base, id: "m-active", user_id: "user-3", role: "admin", display_name: "Gestora ativa", email: "ativa@exemplo.com", is_active: true },
    ];
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    expect(screen.getByText(/acesso inativo/i)).toBeVisible();
    // Só a gestora ativa pode receber transferência/select de role.
    expect(
      screen.getAllByRole("button", { name: /transferir propriedade/i }),
    ).toHaveLength(1);
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /remover acesso/i })).toHaveLength(1);
  });

  it("owner com is_active=false nao concede gestao de acessos", () => {
    state.members = [
      { ...base, id: "m-owner", user_id: "user-1", role: "owner", display_name: "Dona", email: "dona@exemplo.com", is_active: false },
      { ...base, id: "m-active", user_id: "user-3", role: "admin", display_name: "Gestora ativa", email: "ativa@exemplo.com", is_active: true },
    ];
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    expect(screen.getByText(/acesso inativo/i)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /adicionar pessoa/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /transferir propriedade/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("is_active ausente nao e afirmado inativo (contrato opcional preservado)", () => {
    state.members = [
      { ...base, id: "m-owner", user_id: "user-1", role: "owner", display_name: "Dona", email: "dona@exemplo.com" },
      { ...base, id: "m-admin", user_id: "user-3", role: "admin", display_name: "Gestora", email: "gestora@exemplo.com" },
    ];
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    expect(screen.queryByText(/acesso inativo/i)).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /transferir propriedade/i }),
    ).toHaveLength(1);
  });
});
