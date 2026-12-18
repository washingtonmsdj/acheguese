import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProfileMembersManager } from "../ProfileMembersManager";

const removeMember = vi.fn();
const updateRole = vi.fn();
const transferOwnership = vi.fn();
const confirm = vi.fn();
const toast = vi.fn();

vi.mock("../../hooks/useProfileMembers", () => ({
  useProfileMembers: (profileId: string) => ({
    members: [
      {
        id: `owner-${profileId}`,
        user_id: "user-1",
        role: "owner",
        display_name: "Dona",
        email: "dona@exemplo.com",
        joined_at: "2026-01-01T00:00:00Z",
      },
      {
        id: `admin-${profileId}`,
        user_id: "user-2",
        role: "admin",
        display_name: "Gestor",
        email: "gestor@exemplo.com",
        joined_at: "2026-01-01T00:00:00Z",
      },
    ],
    loading: false,
    error: null,
    inviteMemberByEmail: vi.fn(),
    removeMember: (userId: string) => removeMember(profileId, userId),
    updateRole: (userId: string, role: string) => updateRole(profileId, userId, role),
    refetch: vi.fn(),
  }),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("../../services/multi-profile", () => ({
  MultiProfileService: {
    transferOwnership: (profileId: string, userId: string) =>
      transferOwnership(profileId, userId),
  },
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({ confirm, ConfirmDialog: () => null }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("ProfileMembersManager — mutações de acesso (onda 316A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("trocar de empresa durante a confirmação cancela a remoção (não remove na empresa anterior)", async () => {
    const gate = deferred<boolean>();
    confirm.mockReturnValue(gate.promise);
    removeMember.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    const { rerender } = render(
      <ProfileMembersManager profileId="empresa-a" profileType="business" />,
    );

    await user.click(screen.getByRole("button", { name: "Remover acesso" }));
    rerender(<ProfileMembersManager profileId="empresa-b" profileType="business" />);
    await act(async () => {
      gate.resolve(true);
    });

    expect(removeMember).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
  });

  it("trocar de empresa durante a confirmação cancela a transferência de propriedade", async () => {
    const gate = deferred<boolean>();
    confirm.mockReturnValue(gate.promise);
    transferOwnership.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    const { rerender } = render(
      <ProfileMembersManager profileId="empresa-a" profileType="business" />,
    );

    await user.click(
      screen.getByRole("button", { name: "Transferir propriedade" }),
    );
    rerender(<ProfileMembersManager profileId="empresa-b" profileType="business" />);
    await act(async () => {
      gate.resolve(true);
    });

    expect(transferOwnership).not.toHaveBeenCalled();
  });

  it("remoção em andamento desabilita remover/transferir/role e não duplica", async () => {
    confirm.mockResolvedValue(true);
    const gate = deferred<{ success: boolean }>();
    removeMember.mockReturnValue(gate.promise);
    const user = userEvent.setup();
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    const removeButton = screen.getByRole("button", { name: "Remover acesso" });
    await user.click(removeButton);

    expect(removeMember).toHaveBeenCalledTimes(1);
    expect(removeButton).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Transferir propriedade" }),
    ).toBeDisabled();

    await user.click(removeButton);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(removeMember).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve({ success: true });
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Membro removido" }),
    );
  });

  it("falha lançada na remoção vira erro visível, não rejeição silenciosa", async () => {
    confirm.mockResolvedValue(true);
    removeMember.mockRejectedValue(new Error("rede caiu"));
    const user = userEvent.setup();
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    await user.click(screen.getByRole("button", { name: "Remover acesso" }));

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Erro ao remover", variant: "destructive" }),
    );
    expect(screen.getByRole("button", { name: "Remover acesso" })).not.toBeDisabled();
  });
});
