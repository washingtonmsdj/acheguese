import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../hooks/useProfileMembers", () => ({
  useProfileMembers: () => ({
    members: [
      {
        id: "member-owner",
        user_id: "user-1",
        role: "owner",
        display_name: "Dona",
        email: "dona@exemplo.com",
        joined_at: "2026-01-01T12:00:00.000Z",
      },
      {
        id: "member-unknown",
        user_id: "user-2",
        role: "manager",
        display_name: "   ",
        email: "  ",
        joined_at: "nao-e-data",
      },
      {
        id: "member-admin",
        user_id: "user-3",
        role: "admin",
        display_name: "Gestora",
        email: "gestora@exemplo.com",
        joined_at: "2026-02-31T12:00:00.000Z",
      },
    ],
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

describe("ProfileMembersManager — linha fora do contrato (onda348a)", () => {
  it("role desconhecida nao vira badge vazio nem ganha controles de edicao", () => {
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    expect(screen.getByText("Acesso não reconhecido")).toBeVisible();
    // Só a gestora (role provada) pode receber transferência/select de role.
    expect(
      screen.getAllByRole("button", { name: /transferir propriedade/i }),
    ).toHaveLength(1);
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
  });

  it("joined_at invalido/inexistente nao vira Invalid Date nem data inventada", () => {
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Data de entrada não informada/)).toHaveLength(2);
    expect(screen.getByText(/Entrou em/)).toBeVisible();
  });

  it("nome/e-mail so com espacos nao renderizam em branco", () => {
    render(<ProfileMembersManager profileId="empresa-a" profileType="business" />);

    expect(screen.getByText("Pessoa da equipe")).toBeVisible();
  });
});
