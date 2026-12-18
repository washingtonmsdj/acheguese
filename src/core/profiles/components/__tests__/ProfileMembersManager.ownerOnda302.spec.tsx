import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProfileMembersManager } from "../ProfileMembersManager";

const invite = vi.fn();
const toast = vi.fn();

vi.mock("../../hooks/useProfileMembers", () => ({
  useProfileMembers: (profileId: string) => ({
    members: [
      {
        id: `member-${profileId}`,
        user_id: "user-1",
        role: "owner",
        display_name: "Dona",
        email: "dona@exemplo.com",
        joined_at: "2026-01-01T00:00:00Z",
      },
    ],
    loading: false,
    error: null,
    inviteMemberByEmail: (email: string, role: string) =>
      invite(profileId, email, role),
    removeMember: vi.fn(),
    updateRole: vi.fn(),
    refetch: vi.fn(),
  }),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("../../services/multi-profile", () => ({
  MultiProfileService: { transferOwnership: vi.fn() },
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast }),
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: vi.fn(async () => true),
    ConfirmDialog: () => null,
  }),
}));

describe("ProfileMembersManager — convite pertence ao perfil (onda 302A)", () => {
  beforeEach(() => {
    invite.mockReset();
    toast.mockReset();
  });

  it("trocar o perfil fecha o convite aberto e reabrir começa limpo com o papel padrão do novo perfil", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ProfileMembersManager profileId="perfil-a" profileType="professional" />,
    );

    await user.click(screen.getByRole("button", { name: /Adicionar pessoa/ }));
    await user.type(
      screen.getByLabelText(/Email do Usuário/),
      "convidada@exemplo.com",
    );

    // Perfil ativo muda com o convite aberto: e-mail/papel escolhidos para
    // perfil-a (profissional, padrão Membro) não podem conceder acesso a
    // partir de perfil-b.
    rerender(
      <ProfileMembersManager profileId="perfil-b" profileType="business" />,
    );
    expect(screen.queryByLabelText(/Email do Usuário/)).toBeNull();
    expect(invite).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Adicionar pessoa/ }));
    expect(
      (screen.getByLabelText(/Email do Usuário/) as HTMLInputElement).value,
    ).toBe("");
    // Papel padrão de empresa é Gestor (admin), não o Membro herdado do
    // profissional: o convite reaberto envia admin para perfil-b.
    invite.mockResolvedValue({ success: true, data: { message: "ok" } });
    await user.type(
      screen.getByLabelText(/Email do Usuário/),
      "nova@exemplo.com",
    );
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(invite).toHaveBeenCalledWith("perfil-b", "nova@exemplo.com", "admin");
  });

  it("sucesso de convite iniciado num perfil não fecha nem limpa o formulário aberto para outro", async () => {
    const user = userEvent.setup();
    let resolveInvite!: (value: { success: boolean; data: { message: string } }) => void;
    invite.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveInvite = resolve;
        }),
    );
    const { rerender } = render(
      <ProfileMembersManager profileId="perfil-a" profileType="business" />,
    );

    await user.click(screen.getByRole("button", { name: /Adicionar pessoa/ }));
    await user.type(
      screen.getByLabelText(/Email do Usuário/),
      "primeira@exemplo.com",
    );
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(invite).toHaveBeenCalledWith(
      "perfil-a",
      "primeira@exemplo.com",
      "admin",
    );

    rerender(
      <ProfileMembersManager profileId="perfil-b" profileType="business" />,
    );
    await user.click(screen.getByRole("button", { name: /Adicionar pessoa/ }));
    await user.type(
      screen.getByLabelText(/Email do Usuário/),
      "segunda@exemplo.com",
    );

    await act(async () => {
      resolveInvite({ success: true, data: { message: "ok" } });
    });

    expect(
      (screen.getByLabelText(/Email do Usuário/) as HTMLInputElement).value,
    ).toBe("segunda@exemplo.com");
  });
});
