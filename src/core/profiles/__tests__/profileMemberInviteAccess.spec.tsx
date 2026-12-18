import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  members: [] as Array<Record<string, unknown>>,
  confirmResult: false,
  confirm: vi.fn(async () => false),
  invite: vi.fn(async () => ({
    success: true,
    data: {
      success: true,
      accessState: "active",
      acceptanceRequired: false,
      message:
        "Acesso de Gestor concedido imediatamente. Não há etapa de aceite: a pessoa já pode operar este perfil.",
    },
  })),
  toast: vi.fn(),
  rpcInvite: vi.fn(async () => ({
    success: true,
    message: "Manager access granted successfully",
  })),
}));

vi.mock("@/core/profiles/hooks/useProfileMembers", () => ({
  useProfileMembers: () => ({
    members: state.members,
    loading: false,
    error: null,
    inviteMemberByEmail: state.invite,
    removeMember: vi.fn(async () => ({ success: true })),
    updateRole: vi.fn(async () => ({ success: true })),
    refetch: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "owner-1" } }),
}));
vi.mock("../services/multi-profile", () => ({
  MultiProfileService: { transferOwnership: vi.fn() },
}));
vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: state.confirm,
    ConfirmDialog: () => null,
  }),
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: state.toast }),
}));
vi.mock("@/integrations/supabase", () => ({ supabase: {} }));
vi.mock("@/core/session/services/SessionService", () => ({ SessionService: {} }));
vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: { inviteMemberByEmail: state.rpcInvite },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { ProfileMembersManager } from "@/core/profiles/components/ProfileMembersManager";
import { ProfileMembersService } from "@/core/profiles/services/multi-profile/profileMembersService";
import { hasActiveProfileAccess } from "@/core/profiles/services/multi-profile/profileMemberAccess";

const member = (over: Record<string, unknown>) => ({
  id: String(over.user_id),
  profile_id: "profile-1",
  joined_at: "2026-01-01T00:00:00Z",
  ...over,
});

describe("convite Gestor sem aceite (servidor concede na hora)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.confirm.mockImplementation(async () => state.confirmResult);
    state.members = [
      member({ user_id: "owner-1", role: "owner", is_active: true, display_name: "Dono" }),
      member({ user_id: "gestor-1", role: "admin", is_active: true, display_name: "Gestor Ativo" }),
      member({ user_id: "gestor-2", role: "admin", is_active: false, display_name: "Gestor Inativo" }),
    ];
  });

  it("servico nao finge pendente: ativo imediato, sem aceite, sem ingles cru", async () => {
    const r = await ProfileMembersService.inviteMemberByEmail(
      "profile-1",
      "gestor@exemplo.com",
      "admin",
    );
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ accessState: "active", acceptanceRequired: false });
    expect(r.data?.message).toMatch(/Gestor concedido imediatamente/);
    expect(r.data?.message).not.toMatch(/Manager access granted/);
  });

  it("acesso so com is_active === true (fail-closed)", () => {
    expect(hasActiveProfileAccess({ is_active: true })).toBe(true);
    expect(hasActiveProfileAccess({ is_active: false })).toBe(false);
    expect(hasActiveProfileAccess({})).toBe(false);
  });

  it("inativo aparece sem acesso (nao pendente) e sem transferir/alterar role", () => {
    render(<ProfileMembersManager profileId="profile-1" profileType="business" />);
    expect(screen.getByText(/Sem acesso \(inativo\) — não é convite pendente/)).toBeInTheDocument();
    expect(screen.getByText(/Gestor · sem acesso/)).toBeInTheDocument();
    // So o gestor ativo pode receber transferencia.
    expect(screen.getAllByRole("button", { name: /Transferir propriedade/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Remover registro sem acesso" })).toBeInTheDocument();
  });

  it("owner inativo nao gerencia acessos na UI", () => {
    state.members = [
      member({ user_id: "owner-1", role: "owner", is_active: false, display_name: "Dono" }),
    ];
    render(<ProfileMembersManager profileId="profile-1" profileType="business" />);
    expect(screen.queryByRole("button", { name: /Adicionar pessoa/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Somente o proprietario pode convidar/)).toBeInTheDocument();
  });

  it("cancelar a confirmacao nao chama o convite; confirmar concede e avisa imediato", async () => {
    state.confirmResult = false;
    render(<ProfileMembersManager profileId="profile-1" profileType="business" />);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar pessoa/ }));
    expect(screen.getByText(/Sem etapa de aceite/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Email do Usuário/), {
      target: { value: "novo@exemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Conceder acesso" }));
    await waitFor(() => expect(state.confirm).toHaveBeenCalled());
    expect(state.confirm.mock.calls[0][0]).toMatchObject({
      title: "Conceder acesso imediato?",
      confirmLabel: "Conceder acesso agora",
    });
    expect(state.invite).not.toHaveBeenCalled();

    state.confirmResult = true;
    fireEvent.click(screen.getByRole("button", { name: "Conceder acesso" }));
    await waitFor(() => expect(state.invite).toHaveBeenCalledWith("novo@exemplo.com", "admin"));
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Acesso imediato concedido" }),
      ),
    );
  });
});
