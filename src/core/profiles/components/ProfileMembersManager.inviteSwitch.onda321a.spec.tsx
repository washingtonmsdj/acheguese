import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  inviteCalls: [] as Array<{ profileId: string; email: string; role: string }>,
  inviteImpl: null as null | (() => Promise<unknown>),
}));

vi.mock("../hooks/useProfileMembers", () => ({
  useProfileMembers: (profileId: string) => ({
    members: [
      {
        id: `member-${profileId}`,
        user_id: "user-1",
        role: "owner",
        display_name: "Dona",
        email: "dona@exemplo.com",
        joined_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    loading: false,
    error: null,
    inviteMemberByEmail: (email: string, role: string) => {
      mocks.inviteCalls.push({ profileId, email, role });
      return mocks.inviteImpl
        ? mocks.inviteImpl()
        : Promise.resolve({ success: true, data: { message: "ok" } });
    },
    removeMember: vi.fn(),
    updateRole: vi.fn(),
    refetch: vi.fn(),
  }),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: vi.fn().mockResolvedValue(true),
    ConfirmDialog: () => null,
  }),
}));

import { ProfileMembersManager } from "./ProfileMembersManager";

function openInviteForm() {
  if (!screen.queryByLabelText(/email do usuário/i)) {
    fireEvent.click(screen.getByRole("button", { name: /adicionar pessoa/i }));
  }
  return screen.getByLabelText(/email do usuário/i) as HTMLInputElement;
}

describe("ProfileMembersManager — convite não vaza entre empresas (onda321a)", () => {
  beforeEach(() => {
    mocks.toast.mockClear();
    mocks.inviteCalls.length = 0;
    mocks.inviteImpl = null;
  });

  it("trocar de empresa fecha o formulário e não carrega o e-mail digitado", () => {
    const { rerender } = render(
      <ProfileMembersManager profileId="empresa-a" profileType="business" />,
    );
    fireEvent.change(openInviteForm(), {
      target: { value: "gerente-a@exemplo.com" },
    });

    rerender(
      <ProfileMembersManager profileId="empresa-b" profileType="business" />,
    );

    // Formulário da A não segue aberto na B...
    expect(screen.queryByLabelText(/email do usuário/i)).not.toBeInTheDocument();
    // ...e ao abrir na B nasce vazio: ninguém é convidado para a empresa errada.
    expect(openInviteForm().value).toBe("");
    expect(mocks.inviteCalls).toEqual([]);
  });

  it("sucesso do convite da A após troca não apaga o formulário da B nem anuncia sucesso nela", async () => {
    let resolveInvite: (value: unknown) => void = () => {};
    mocks.inviteImpl = () =>
      new Promise((resolve) => {
        resolveInvite = resolve;
      });

    const { rerender } = render(
      <ProfileMembersManager profileId="empresa-a" profileType="business" />,
    );
    fireEvent.change(openInviteForm(), {
      target: { value: "gerente-a@exemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^adicionar$/i }));
    expect(mocks.inviteCalls).toEqual([
      { profileId: "empresa-a", email: "gerente-a@exemplo.com", role: "admin" },
    ]);

    rerender(
      <ProfileMembersManager profileId="empresa-b" profileType="business" />,
    );
    fireEvent.change(openInviteForm(), {
      target: { value: "gerente-b@exemplo.com" },
    });

    await act(async () => {
      resolveInvite({ success: true, data: { message: "ok" } });
    });

    expect(
      (screen.getByLabelText(/email do usuário/i) as HTMLInputElement).value,
    ).toBe("gerente-b@exemplo.com");
    expect(mocks.toast).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: "Acesso concedido" }),
    );
  });

  it("sucesso na mesma empresa fecha, limpa e anuncia o convite", async () => {
    render(
      <ProfileMembersManager profileId="empresa-a" profileType="business" />,
    );
    fireEvent.change(openInviteForm(), {
      target: { value: "gerente-a@exemplo.com" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^adicionar$/i }));
    });

    expect(mocks.inviteCalls).toEqual([
      { profileId: "empresa-a", email: "gerente-a@exemplo.com", role: "admin" },
    ]);
    expect(screen.queryByLabelText(/email do usuário/i)).not.toBeInTheDocument();
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Acesso concedido" }),
    );
    expect(openInviteForm().value).toBe("");
  });
});
