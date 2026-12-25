import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { adminRolesService } from "@/core/admin";
import { AdminUserService } from "@/core/admin/services/AdminUserService";
import AdminRoles from "./AdminRoles";

vi.mock("@/core/admin", () => ({
  ROLE_EXPIRING_WINDOW_DAYS: 7,
  adminRolesService: {
    getStats: vi.fn(),
    getAllRoles: vi.fn(),
    getExpiringRoles: vi.fn(),
    grantRole: vi.fn(),
    revokeRole: vi.fn(),
    renewRole: vi.fn(),
  },
}));

vi.mock("@/core/admin/services/AdminUserService", () => ({
  AdminUserService: {
    listUsers: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockedRoles = vi.mocked(adminRolesService);
const mockedUsers = vi.mocked(AdminUserService);
const mockedToast = vi.mocked(toast);

const candidate = {
  user_id: "11111111-1111-4111-8111-111111111111",
  email: "maria@example.com",
  phone: "",
  created_at: "2026-01-01T00:00:00.000Z",
  last_sign_in_at: null,
  email_confirmed: true,
  primary_profile: {
    id: "profile-1",
    profile_type: "personal",
    name: "Maria Silva",
    username: "maria",
    avatar_url: null,
    public_neighborhood: null,
    public_city: null,
    verified: false,
    is_active: true,
    is_suspended: false,
    suspended_until: null,
    suspension_reason: null,
    reputation: 0,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  profiles: [],
  roles: ["user"],
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AdminRoles />
    </QueryClientProvider>,
  );
}

async function openGrantAndSelectUserAndRole() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /conceder role/i }));
  await user.type(
    screen.getByLabelText("Usuário"),
    "maria",
  );
  await user.click(
    await screen.findByRole("button", { name: /maria@example\.com/i }),
  );
  await user.click(screen.getByLabelText("Role"));
  await user.click(await screen.findByRole("option", { name: "Moderador" }));
  return user;
}

describe("AdminRoles — conceder role (onda 281)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedRoles.getStats.mockResolvedValue({
      totalRoles: 1,
      activeRoles: 1,
      expiredRoles: 0,
      byRole: { user: 1 },
      recentGrants: 0,
    });
    mockedRoles.getAllRoles.mockResolvedValue({
      data: [],
      count: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
    mockedRoles.getExpiringRoles.mockResolvedValue([]);
    mockedUsers.listUsers.mockResolvedValue({
      users: [candidate],
      total: 1,
      page: 0,
      pageSize: 10,
    });
  });

  it("botão abre o diálogo e a confirmação fica bloqueada sem usuário/role", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: /conceder role/i }));

    expect(
      screen.getByRole("heading", { name: /conceder role/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^conceder$/i }),
    ).toBeDisabled();
    expect(mockedRoles.grantRole).not.toHaveBeenCalled();
  });

  it("sucesso só após a confirmação do service; chama grantRole com usuário e role escolhidos", async () => {
    let resolveGrant: (value: boolean) => void = () => undefined;
    mockedRoles.grantRole.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveGrant = resolve;
        }),
    );
    renderPage();
    const user = await openGrantAndSelectUserAndRole();

    await user.type(
      screen.getByLabelText(/motivo/i),
      "Moderação do bairro",
    );
    await user.click(
      screen.getByRole("button", { name: /^conceder$/i }),
    );

    expect(mockedRoles.grantRole).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: candidate.user_id,
        role: "moderator",
        reason: "Moderação do bairro",
      }),
    );
    // Pendente: nenhum sucesso anunciado antes do ack do servidor.
    expect(
      screen.getByRole("button", { name: /concedendo/i }),
    ).toBeDisabled();
    expect(mockedToast.success).not.toHaveBeenCalled();

    resolveGrant(true);

    await waitFor(() =>
      expect(mockedToast.success).toHaveBeenCalledWith(
        "Role concedido com sucesso",
      ),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /^conceder$/i }),
      ).not.toBeInTheDocument(),
    );
  });

  it("erro do servidor é honesto: sem sucesso, diálogo aberto e seleção preservada", async () => {
    mockedRoles.grantRole.mockRejectedValue(
      new Error("Role is already active for this user"),
    );
    renderPage();
    const user = await openGrantAndSelectUserAndRole();

    await user.click(
      screen.getByRole("button", { name: /^conceder$/i }),
    );

    await waitFor(() =>
      expect(mockedToast.error).toHaveBeenCalledWith(
        expect.any(String),
      ),
    );
    expect(mockedToast.success).not.toHaveBeenCalled();
    expect(screen.getByText("maria@example.com")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^conceder$/i }),
    ).toBeEnabled();
  });

  it("busca sem resultados não inventa usuário nem libera a concessão", async () => {
    mockedUsers.listUsers.mockResolvedValue({
      users: [],
      total: 0,
      page: 0,
      pageSize: 10,
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: /conceder role/i }));
    await user.type(screen.getByLabelText("Usuário"), "ninguem");

    expect(
      await screen.findByText(/nenhum usuário encontrado/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^conceder$/i }),
    ).toBeDisabled();
    expect(mockedRoles.grantRole).not.toHaveBeenCalled();
  });
});
