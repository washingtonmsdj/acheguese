import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminRoles from "../AdminRoles";

const mocks = vi.hoisted(() => ({
  getStats: vi.fn(),
  getAllRoles: vi.fn(),
  getExpiringRoles: vi.fn(),
  grantRole: vi.fn(),
  revokeRole: vi.fn(),
  renewRole: vi.fn(),
  listUsers: vi.fn(),
}));

vi.mock("@/core/admin", () => ({
  ROLE_EXPIRING_WINDOW_DAYS: 7,
  adminRolesService: {
    getStats: mocks.getStats,
    getAllRoles: mocks.getAllRoles,
    getExpiringRoles: mocks.getExpiringRoles,
    grantRole: mocks.grantRole,
    revokeRole: mocks.revokeRole,
    renewRole: mocks.renewRole,
  },
}));

vi.mock("@/core/admin/services/AdminUserService", () => ({
  AdminUserService: { listUsers: mocks.listUsers },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AdminRoles />
    </QueryClientProvider>,
  );
}

const emptyRolesPage = {
  data: [],
  count: 0,
  page: 1,
  limit: 20,
  totalPages: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStats.mockResolvedValue({
    totalRoles: 0,
    activeRoles: 0,
    expiredRoles: 0,
    byRole: {},
    recentGrants: 0,
  });
  mocks.getAllRoles.mockResolvedValue(emptyRolesPage);
  mocks.getExpiringRoles.mockResolvedValue([]);
  mocks.grantRole.mockResolvedValue(true);
  mocks.listUsers.mockResolvedValue({
    users: [
      {
        user_id: "11111111-1111-4111-8111-111111111111",
        email: "maria@example.com",
        phone: "",
        created_at: "2026-01-01T00:00:00.000Z",
        last_sign_in_at: null,
        email_confirmed: true,
        primary_profile: {},
        profiles: [],
        roles: ["user"],
      },
    ],
    total: 1,
    page: 0,
    pageSize: 10,
  });
});

describe("AdminRoles", () => {
  it("erro de leitura nao vira lista vazia nem zero — mostra erro com retry", async () => {
    mocks.getStats.mockRejectedValue(new Error("stats down"));
    mocks.getAllRoles.mockRejectedValue(new Error("roles down"));

    renderPage();

    expect(
      await screen.findByText("Falha ao carregar os roles"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Falha ao carregar as estatísticas de roles"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum role encontrado para os filtros atuais"),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /tentar novamente/i }).length).toBeGreaterThan(0);
  });

  it("lista vazia de verdade mostra estado vazio", async () => {
    renderPage();

    expect(
      await screen.findByText("Nenhum role encontrado para os filtros atuais"),
    ).toBeInTheDocument();
  });

  it("Conceder Role abre dialogo, busca usuario e concede via servico", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("Nenhum role encontrado para os filtros atuais");
    await user.click(screen.getByRole("button", { name: /conceder role/i }));

    const searchInput = await screen.findByLabelText("Usuário");
    await user.type(searchInput, "maria");

    const candidate = await screen.findByRole("button", {
      name: /maria@example\.com/i,
    });
    await user.click(candidate);

    await user.click(screen.getByLabelText("Role"));
    await user.click(await screen.findByRole("option", { name: "Moderador" }));

    await user.click(screen.getByRole("button", { name: /^conceder$/i }));

    await waitFor(() => expect(mocks.grantRole).toHaveBeenCalledTimes(1));
    expect(mocks.grantRole).toHaveBeenCalledWith({
      userId: "11111111-1111-4111-8111-111111111111",
      role: "moderator",
      expiresAt: undefined,
      reason: undefined,
    });
  });

  it("aba Expirando: erro nao vira 'nenhum expirando'", async () => {
    mocks.getExpiringRoles.mockRejectedValue(new Error("expiring down"));
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("Nenhum role encontrado para os filtros atuais");
    await user.click(screen.getByRole("tab", { name: /expirando/i }));

    expect(
      await screen.findByText("Falha ao carregar roles expirando"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum role expirando nos próximos 7 dias"),
    ).not.toBeInTheDocument();
  });
});
